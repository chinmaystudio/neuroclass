-- Per-browser session transfer, anonymous watermark and equivalent question sets.
BEGIN;
SET LOCAL lock_timeout = '4s';
ALTER TABLE public.attempts
 ADD COLUMN forward_index integer CHECK (forward_index >= 0), ADD COLUMN writer_id uuid, ADD COLUMN writer_generation integer NOT NULL DEFAULT 0,
 ADD COLUMN requested_writer uuid, ADD COLUMN request_code uuid,
 ADD COLUMN requested_at timestamptz, ADD COLUMN paper_version integer,
 ADD COLUMN watermark_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.attempt_answers ADD COLUMN writer_generation integer NOT NULL DEFAULT 0;

-- Every grouped paper contains adjacent variants of equal weight and type.
-- Check both the version and the exact membership at the insert boundary.
CREATE OR REPLACE FUNCTION public.nc_exam_start_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE t public.tests; width integer; total integer; selected integer; slots integer;
BEGIN
  SELECT * INTO t FROM public.tests WHERE id=NEW.test_id FOR SHARE;
  IF NOT FOUND OR t.status <> 'published' OR t.review_opened_at IS NOT NULL
     OR t.scheduled_end<=clock_timestamp() OR t.scheduled_start>clock_timestamp()
     OR NEW.classroom_id IS DISTINCT FROM t.classroom_id
     OR (NEW.paper_version IS NOT NULL AND NEW.paper_version<>t.paper_version)
     OR (t.security->>'singleDevice'='true' AND NEW.writer_id IS NULL)
    THEN RAISE EXCEPTION 'Paper changed or closed' USING ERRCODE='NC001'; END IF;
  NEW.forward_index:=CASE WHEN (t.config->>'allowBackNavigation')::boolean IS FALSE THEN 0 END;
  width:=coalesce((t.config->>'variantsPerSlot')::int,1);
  IF width NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Bad group size'; END IF;
  SELECT count(*),count(*) FILTER (WHERE NEW.question_order ? q.id::text),
    count(DISTINCT (q.position / width)) FILTER (WHERE NEW.question_order ? q.id::text)
    INTO total,selected,slots FROM public.test_questions q WHERE q.test_id=t.id;
  IF total=0 OR total<>width*slots OR selected<>slots OR selected<>jsonb_array_length(NEW.question_order)
    THEN RAISE EXCEPTION 'Question set changed' USING ERRCODE='NC001'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.nc_guard_generation() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE current_generation integer; cursor_index integer; current_id text;
BEGIN
  SELECT writer_generation,forward_index,question_order->>forward_index
    INTO current_generation,cursor_index,current_id FROM public.attempts WHERE id=NEW.attempt_id FOR UPDATE;
  IF cursor_index IS NOT NULL AND current_id IS DISTINCT FROM NEW.question_id::text
    THEN RAISE EXCEPTION 'Question closed' USING ERRCODE='NC003'; END IF;
  IF NEW.writer_generation IS DISTINCT FROM current_generation
    THEN RAISE EXCEPTION 'Writing session changed' USING ERRCODE='NC003'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER nc_writer_check BEFORE INSERT OR UPDATE OF response,revision,marked_for_review ON public.attempt_answers
  FOR EACH ROW WHEN (NEW.response IS NOT NULL OR NEW.revision<>0 OR NEW.awarded_marks IS NULL)
  EXECUTE FUNCTION public.nc_guard_generation();

CREATE FUNCTION public.nc_submit_session(p_id uuid,p_student text,p_writer uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE a public.attempts;
BEGIN
 SELECT * INTO a FROM public.attempts WHERE id=p_id AND student_id=p_student FOR UPDATE;
 IF NOT FOUND OR a.status<>'in_progress' THEN RETURN false; END IF;
 IF a.writer_id IS NOT NULL AND a.writer_id IS DISTINCT FROM p_writer
   THEN RAISE EXCEPTION 'Writing session changed' USING ERRCODE='NC003'; END IF;
 RETURN public.nc_submit_exam(p_id,p_student,false);
END $$;

CREATE FUNCTION public.nc_move_exam(p_id uuid,p_code uuid,p_owner text,p_approve boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 UPDATE public.attempts a SET
   writer_id=CASE WHEN p_approve THEN a.requested_writer ELSE a.writer_id END,
   writer_generation=writer_generation+CASE WHEN p_approve THEN 1 ELSE 0 END,
   requested_writer=NULL, request_code=NULL, requested_at=NULL
 WHERE a.id=p_id AND a.request_code=p_code AND a.requested_writer IS NOT NULL
   AND a.requested_at>now()-interval '5 minutes' AND a.status IN ('in_progress','calibrating')
   AND (a.expires_at IS NULL OR a.expires_at>now())
   AND EXISTS(SELECT FROM public.classrooms c WHERE c.id=a.classroom_id AND c.user_id=p_owner);
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.nc_guard_generation(),public.nc_submit_session(uuid,text,uuid),
 public.nc_move_exam(uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nc_submit_session(uuid,text,uuid),public.nc_move_exam(uuid,uuid,text,boolean) TO service_role;

CREATE FUNCTION public.nc_exam_progress(p_test uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(r),'[]'::jsonb) FROM (
    SELECT a.id AS attempt,count(aa.id) FILTER (WHERE aa.response IS NOT NULL) AS saved,max(aa.saved_at) AS "lastSave"
    FROM public.attempts a LEFT JOIN public.attempt_answers aa ON aa.attempt_id=a.id
    WHERE a.test_id=p_test AND a.status IN ('calibrating','in_progress') GROUP BY a.id
  ) r
$$;

ALTER TABLE public.proctoring_events ADD COLUMN event_key uuid;
CREATE UNIQUE INDEX nc_event_once ON public.proctoring_events(attempt_id,event_key) WHERE event_key IS NOT NULL;

-- Serialize counter updates with the event insert. A retried delivery has
-- the same event key and contributes no second warning.
CREATE FUNCTION public.nc_record_signals(p_attempt uuid,p_events jsonb,p_extra integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE a public.attempts; e jsonb; added integer:=0; recorded integer:=0; signal_score numeric;
  threshold integer; escalated boolean;
BEGIN
 SELECT * INTO a FROM public.attempts WHERE id=p_attempt FOR UPDATE;
 IF NOT FOUND OR a.status NOT IN ('calibrating','in_progress') THEN RAISE EXCEPTION 'Attempt closed' USING ERRCODE='NC002'; END IF;
 SELECT coalesce((security->>'warningEscalationThreshold')::int,5) INTO threshold FROM public.tests WHERE id=a.test_id;
 FOR e IN SELECT * FROM jsonb_array_elements(p_events) LOOP
   INSERT INTO public.proctoring_events(attempt_id,test_id,classroom_id,student_user_id,event_type,category,
     severity,source,confidence,details,bbox,occurred_at,event_key)
   VALUES(a.id,a.test_id,a.classroom_id,a.student_id,e->>'event_type',e->>'category',e->>'severity',
     'browser',(e->>'confidence')::numeric,e->'details',nullif(e->'bbox','null'::jsonb),
     (e->>'occurred_at')::timestamptz,(e->>'key')::uuid)
     ON CONFLICT DO NOTHING;
   IF FOUND THEN
     recorded:=recorded+1;
     IF a.status='in_progress' AND (e->>'warn')::boolean THEN added:=added+1; END IF;
   END IF;
 END LOOP;
 added:=added+greatest(0,p_extra);
 SELECT greatest(0,round(100-coalesce(sum(
   (CASE severity WHEN 'critical' THEN 25 WHEN 'high' THEN 15 WHEN 'medium' THEN 6 WHEN 'low' THEN 2 ELSE 0 END)
   *coalesce(confidence,0.5)),0),1))
 INTO signal_score FROM public.proctoring_events WHERE attempt_id=a.id AND review_status<>'dismissed';
 escalated:=coalesce((a.proctoring_state->>'escalated')::boolean,false);
 IF NOT escalated AND a.warning_count+added>=threshold THEN
   escalated:=true;
   INSERT INTO public.proctoring_events(attempt_id,test_id,classroom_id,student_user_id,event_type,category,severity,source,confidence,details)
   VALUES(a.id,a.test_id,a.classroom_id,a.student_id,'teacher_alert','service','info','server',1,jsonb_build_object('threshold',threshold));
 END IF;
 UPDATE public.attempts SET integrity_score=signal_score,risk_level=CASE WHEN signal_score<60 THEN 'high' WHEN signal_score<85 THEN 'medium' ELSE 'low' END,
   warning_count=a.warning_count+added,proctoring_state=a.proctoring_state||jsonb_build_object('escalated',escalated) WHERE id=a.id;
 RETURN jsonb_build_object('integrityScore',signal_score,'warningCount',a.warning_count+added,'escalated',escalated,'recorded',recorded);
END $$;

CREATE FUNCTION public.nc_prune_exam_events() RETURNS integer LANGUAGE plpgsql SET search_path='' AS $$
DECLARE n integer;
BEGIN
 WITH due AS (
   SELECT e.id FROM public.proctoring_events e JOIN public.attempts a ON e.attempt_id=a.id
   JOIN public.tests t ON t.id=a.test_id
   WHERE a.status IN ('evaluated','abandoned','expired') AND a.finished_at IS NOT NULL
    AND greatest(a.finished_at,e.occurred_at)<now()-make_interval(days=>greatest(1,coalesce((t.security->>'evidenceRetentionDays')::integer,30)))
    AND NOT EXISTS(SELECT FROM public.assessment_appeals p WHERE p.attempt_id=a.id AND p.status='open')
    ORDER BY e.occurred_at LIMIT 1000 FOR UPDATE OF e SKIP LOCKED
 )
 DELETE FROM public.proctoring_events WHERE id IN (SELECT id FROM due);
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.nc_record_signals(uuid,jsonb,integer),public.nc_exam_progress(uuid),
 public.nc_prune_exam_events() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nc_record_signals(uuid,jsonb,integer),public.nc_exam_progress(uuid),
 public.nc_prune_exam_events() TO service_role;
COMMIT;
