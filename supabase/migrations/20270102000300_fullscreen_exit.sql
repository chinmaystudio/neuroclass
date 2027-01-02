-- A confirmed fullscreen exit and its submission must commit together.
BEGIN;
SET LOCAL lock_timeout = '4s';

CREATE FUNCTION public.nc_submit_fullscreen_exit(
  p_attempt uuid, p_student text, p_writer uuid, p_generation integer, p_events jsonb
) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  a public.attempts;
  policy jsonb;
  signals jsonb;
  won boolean := false;
BEGIN
  SELECT * INTO a FROM public.attempts WHERE id=p_attempt AND student_id=p_student FOR UPDATE;
  IF NOT FOUND OR a.writer_generation IS DISTINCT FROM p_generation
     OR (a.writer_id IS NOT NULL AND a.writer_id IS DISTINCT FROM p_writer)
    THEN RAISE EXCEPTION 'Session changed' USING ERRCODE='NC003'; END IF;
  IF a.status <> 'in_progress' THEN
    RETURN jsonb_build_object('submitted',false,'status',a.status,'receipt',a.submission_receipt);
  END IF;
  SELECT security INTO policy FROM public.tests WHERE id=a.test_id;
  IF NOT coalesce((policy->>'requireFullscreen')::boolean,true)
    OR policy->>'fullscreenExitPolicy' IS DISTINCT FROM 'auto_submit'
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(p_events) e WHERE e->>'event_type'='fullscreen_exit')
    THEN RAISE EXCEPTION 'Fullscreen policy changed' USING ERRCODE='NC003'; END IF;

  signals := public.nc_record_signals(a.id,p_events,0);
  won := public.nc_submit_exam(a.id,p_student,false);
  IF won THEN
    UPDATE public.attempts SET status='auto_submitted', submission_source='fullscreen_exit'
      WHERE id=a.id AND submission_source='student';
  END IF;
  SELECT * INTO a FROM public.attempts WHERE id=p_attempt;
  RETURN signals || jsonb_build_object('submitted',won,'status',a.status,
    'submissionSource',a.submission_source,'receipt',a.submission_receipt);
END $$;
REVOKE ALL ON FUNCTION public.nc_submit_fullscreen_exit(uuid,text,uuid,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nc_submit_fullscreen_exit(uuid,text,uuid,integer,jsonb) TO service_role;
COMMIT;
