-- Apply before the matching backend. Scheduling is separate (see docs/exam-phase1.md).
BEGIN;
SET LOCAL lock_timeout = '4s';

ALTER TABLE public.tests ADD COLUMN paper_version integer NOT NULL DEFAULT 0,
  ADD COLUMN review_opened_at timestamptz;
ALTER TABLE public.attempts ADD COLUMN submission_receipt jsonb,
  ADD COLUMN grading_due_at timestamptz, ADD COLUMN grading_token uuid,
  ADD COLUMN grading_tries integer NOT NULL DEFAULT 0;
CREATE INDEX nc_due_grading ON public.attempts(grading_due_at) WHERE grading_due_at IS NOT NULL;
CREATE INDEX nc_due_expiry ON public.attempts(expires_at) WHERE status='in_progress';

-- Require an unchanged paper at save and at attempt creation. The shared
-- lock allows simultaneous starts but serializes against changes to the test.
CREATE FUNCTION public.nc_exam_start_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE t public.tests;
BEGIN
  SELECT * INTO t FROM public.tests WHERE id=NEW.test_id FOR SHARE;
  IF NOT FOUND OR t.status <> 'published' OR t.review_opened_at IS NOT NULL
    OR t.scheduled_end <= clock_timestamp() OR t.scheduled_start > clock_timestamp()
    OR NEW.classroom_id IS DISTINCT FROM t.classroom_id
    OR (SELECT coalesce(jsonb_agg(id ORDER BY id),'[]') FROM public.test_questions WHERE test_id=t.id)
       IS DISTINCT FROM (SELECT jsonb_agg(v ORDER BY v) FROM jsonb_array_elements_text(NEW.question_order) x(v))
  THEN RAISE EXCEPTION 'Paper changed or closed' USING ERRCODE='NC001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER nc_exam_start BEFORE INSERT ON public.attempts
  FOR EACH ROW WHEN (NEW.status IN ('calibrating','in_progress')) EXECUTE FUNCTION public.nc_exam_start_guard();

CREATE FUNCTION public.nc_replace_exam_paper(p_actor text,p_test_id uuid,p_version integer,p_rows jsonb)
RETURNS numeric LANGUAGE plpgsql SET search_path='' AS $$
DECLARE t public.tests; q jsonb; tc jsonb; qid uuid; n integer:=0; total numeric:=0;
BEGIN
  SELECT s.* INTO t FROM public.tests s JOIN public.classrooms c ON c.id=s.classroom_id
    WHERE s.id=p_test_id AND c.user_id=p_actor FOR UPDATE OF s;
  IF NOT FOUND OR t.paper_version IS DISTINCT FROM p_version OR t.status='archived'
    OR t.review_opened_at IS NOT NULL OR EXISTS(SELECT FROM public.attempts WHERE test_id=t.id)
    THEN RAISE EXCEPTION 'Paper changed or locked' USING ERRCODE='NC001'; END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)>300
    OR (t.status<>'draft' AND jsonb_array_length(p_rows)=0)
    OR (t.exam_mode='coding' AND NOT EXISTS(SELECT FROM jsonb_array_elements(p_rows) j WHERE j->>'type'='coding'))
    THEN RAISE EXCEPTION 'Invalid paper'; END IF;
  DELETE FROM public.test_questions WHERE test_id=t.id;
  FOR q IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    INSERT INTO public.test_questions(test_id,position,type,prompt,options,answer_key,marks,negative_marks,explanation,coding)
    VALUES(t.id,n,q->>'type',q->>'prompt',q->'options',q->'answer_key',(q->>'marks')::numeric,
      (q->>'negative_marks')::numeric,q->>'explanation',nullif(q->'coding','null'::jsonb)) RETURNING id INTO qid;
    IF q->>'type'='coding' THEN
      IF jsonb_typeof(q->'cases') IS DISTINCT FROM 'array' OR jsonb_array_length(q->'cases') NOT BETWEEN 1 AND 50
        THEN RAISE EXCEPTION 'Missing coding cases'; END IF;
      FOR tc IN SELECT * FROM jsonb_array_elements(q->'cases') LOOP
        INSERT INTO public.coding_test_cases(question_id,position,input,expected_output,is_hidden,weight)
        VALUES(qid,(tc->>'position')::integer,tc->>'input',tc->>'expected_output',
          (tc->>'is_hidden')::boolean,(tc->>'weight')::numeric);
      END LOOP;
    END IF;
    total:=total+(q->>'marks')::numeric; n:=n+1;
  END LOOP;
  UPDATE public.tests SET total_marks=total,questions='[]',paper_version=paper_version+1,
    updated_at=clock_timestamp() WHERE id=t.id;
  RETURN total;
END $$;

-- Changing answers and issuing a receipt share the same row lock. Grade-only
-- writes (including inserting blank grade rows) never change the submitted work.
CREATE FUNCTION public.nc_exam_answer_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE a public.attempts; grace integer;
BEGIN
  IF TG_OP='UPDATE' AND (OLD.attempt_id,OLD.question_id) IS DISTINCT FROM (NEW.attempt_id,NEW.question_id)
    THEN RAISE EXCEPTION 'Answer identity cannot change'; END IF;
  SELECT * INTO a FROM public.attempts WHERE id=NEW.attempt_id FOR UPDATE;
  IF TG_OP='INSERT' AND NEW.response IS NULL AND NEW.revision=0 AND NOT NEW.marked_for_review
     AND a.status IN ('submitted','auto_submitted','evaluated','flagged') AND NEW.awarded_marks IS NOT NULL
    THEN RETURN NEW; END IF;
  SELECT coalesce((config->>'submissionGraceSeconds')::integer,20) INTO grace FROM public.tests WHERE id=a.test_id;
  IF a.status IS DISTINCT FROM 'in_progress' OR NOT (a.question_order ? NEW.question_id::text)
     OR clock_timestamp()>a.expires_at+make_interval(secs=>grace)
    THEN RAISE EXCEPTION 'Answers closed' USING ERRCODE='NC002'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER nc_exam_answer_write BEFORE INSERT OR UPDATE OF response,marked_for_review,revision,attempt_id,question_id
  ON public.attempt_answers FOR EACH ROW EXECUTE FUNCTION public.nc_exam_answer_guard();

CREATE FUNCTION public.nc_submit_exam(p_id uuid,p_student text,p_timeout_only boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE a public.attempts; stamp timestamptz; late boolean; revs jsonb; grace integer;
BEGIN
  SELECT * INTO a FROM public.attempts WHERE id=p_id AND student_id=p_student FOR UPDATE;
  IF NOT FOUND OR a.status<>'in_progress' THEN RETURN false; END IF;
  stamp:=clock_timestamp();
  SELECT coalesce((config->>'submissionGraceSeconds')::integer,20) INTO grace FROM public.tests WHERE id=a.test_id;
  late:=coalesce(stamp>a.expires_at,false);
  IF p_timeout_only AND (NOT late OR stamp<=a.expires_at+make_interval(secs=>grace)) THEN RETURN false; END IF;
  SELECT coalesce(jsonb_object_agg(question_id::text,revision),'{}') INTO revs
    FROM public.attempt_answers WHERE attempt_id=p_id;
  UPDATE public.attempts SET status=CASE WHEN late THEN 'auto_submitted' ELSE 'submitted' END,
    submission_source=CASE WHEN late THEN 'timeout' ELSE 'student' END, submitted_at=stamp,finished_at=stamp,
    submission_receipt=jsonb_build_object('id',gen_random_uuid(),'attemptId',p_id,'submittedAt',stamp,'revisions',revs),
    grading_due_at=stamp WHERE id=p_id;
  RETURN true;
END $$;

CREATE FUNCTION public.nc_expire_exams(p_limit integer DEFAULT 250)
RETURNS integer LANGUAGE plpgsql SET search_path='' AS $$
DECLARE a record; n integer:=0;
BEGIN
  FOR a IN SELECT s.id,s.student_id FROM public.attempts s JOIN public.tests t ON t.id=s.test_id
    WHERE s.status='in_progress' AND s.expires_at<now()
      AND s.expires_at+make_interval(secs=>coalesce((t.config->>'submissionGraceSeconds')::integer,20))<now()
    ORDER BY s.expires_at LIMIT least(greatest(p_limit,1),500) FOR UPDATE OF s SKIP LOCKED
  LOOP
    IF public.nc_submit_exam(a.id,a.student_id,true) THEN n:=n+1; END IF;
  END LOOP;
  -- A setup that never started has no answers or grades.
  WITH idle AS (SELECT a1.id FROM public.attempts a1 JOIN public.tests t ON t.id=a1.test_id
    WHERE a1.status='calibrating' AND (t.status IN ('closed','archived') OR t.scheduled_end<=now())
    LIMIT 500 FOR UPDATE OF a1 SKIP LOCKED)
  UPDATE public.attempts SET status='abandoned',finished_at=now() WHERE id IN (SELECT id FROM idle);
  RETURN n;
END $$;

-- A worker crash leaves a lease. Another worker may claim it after expiry.
CREATE FUNCTION public.nc_claim_exam_grade(p_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE job record;
BEGIN
  WITH due AS (SELECT id FROM public.attempts WHERE grading_due_at<=now()
    AND status IN ('submitted','auto_submitted') AND (p_id IS NULL OR id=p_id)
    ORDER BY grading_due_at LIMIT 1 FOR UPDATE SKIP LOCKED)
  UPDATE public.attempts SET grading_due_at=now()+interval '3 minutes',grading_token=gen_random_uuid(),
    grading_tries=grading_tries+1 WHERE id IN (SELECT id FROM due)
    RETURNING id,test_id,grading_token,grading_tries INTO job;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN to_jsonb(job);
END $$;

-- Record the first actual disclosure while holding the paper lock. From this
-- point reopening would expose previously reviewed questions to new attempts.
CREATE FUNCTION public.nc_open_exam_review(p_test_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE t public.tests;
BEGIN
  SELECT * INTO t FROM public.tests WHERE id=p_test_id FOR UPDATE;
  IF NOT FOUND OR NOT (t.results_released OR coalesce((t.config->>'releaseResultsImmediately')::boolean,false))
    OR NOT (t.status IN ('closed','archived') OR (t.status='published' AND t.scheduled_end IS NOT NULL AND t.scheduled_end<=now()))
    OR EXISTS(SELECT FROM public.attempts WHERE test_id=p_test_id AND status IN ('calibrating','in_progress'))
    THEN RETURN false; END IF;
  IF t.review_opened_at IS NULL THEN
    UPDATE public.tests SET review_opened_at=now() WHERE id=p_test_id;
  END IF;
  RETURN true;
END $$;

CREATE FUNCTION public.nc_exam_paper_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF OLD.review_opened_at IS NOT NULL AND
    (NEW.review_opened_at IS DISTINCT FROM OLD.review_opened_at
     OR (NEW.status='published' AND (OLD.status<>'published' OR NEW.scheduled_end IS NULL OR NEW.scheduled_end>now())))
    THEN RAISE EXCEPTION 'Reviewed test cannot reopen' USING ERRCODE='NC001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER nc_review_guard BEFORE UPDATE ON public.tests FOR EACH ROW EXECUTE FUNCTION public.nc_exam_paper_guard();

-- Version draft replacements made by the older MCP transaction as well.
CREATE FUNCTION public.nc_bump_paper_version() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  NEW.paper_version:=OLD.paper_version+1;
  RETURN NEW;
END $$;
CREATE TRIGGER nc_version_paper BEFORE UPDATE OF questions ON public.tests
  FOR EACH ROW EXECUTE FUNCTION public.nc_bump_paper_version();

REVOKE ALL ON FUNCTION public.nc_replace_exam_paper(text,uuid,integer,jsonb),
 public.nc_submit_exam(uuid,text,boolean),public.nc_expire_exams(integer),public.nc_claim_exam_grade(uuid),
 public.nc_open_exam_review(uuid),public.nc_exam_answer_guard(),public.nc_exam_start_guard(),
 public.nc_exam_paper_guard(),public.nc_bump_paper_version() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nc_replace_exam_paper(text,uuid,integer,jsonb),
 public.nc_submit_exam(uuid,text,boolean),public.nc_expire_exams(integer),public.nc_claim_exam_grade(uuid),
 public.nc_open_exam_review(uuid) TO service_role;
COMMIT;
