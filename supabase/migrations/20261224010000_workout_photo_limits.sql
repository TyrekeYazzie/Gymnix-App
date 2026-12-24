-- Limits what the workout-photos bucket accepts: JPEG only, 10 MB at most.
--
-- Before: no limit of its own, so a script using someone's login could fill
-- storage with huge files of any kind.
--
-- The app shrinks photos to 1280px before uploading, far below this. The
-- limit is loose on purpose: version 1.0.1 still uploads full-size photos,
-- and a tight one would make those fail. Photos already stored aren't touched.
--
-- Safe to run more than once.
update storage.buckets
set file_size_limit = 10485760, allowed_mime_types = array['image/jpeg']
where id = 'workout-photos'
returning id, file_size_limit, allowed_mime_types;
