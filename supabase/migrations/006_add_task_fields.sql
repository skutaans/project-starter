-- Add task_type and to_be_made columns to tasks table
ALTER TABLE public.tasks
ADD COLUMN IF NOT EXISTS task_type TEXT DEFAULT '',
ADD COLUMN IF NOT EXISTS to_be_made BOOLEAN DEFAULT false;

-- Add index for task_type if needed
CREATE INDEX IF NOT EXISTS idx_tasks_task_type ON public.tasks(task_type);

