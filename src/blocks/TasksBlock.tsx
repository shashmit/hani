import { useIsDesktop } from '@/lib/useDesktop';
import { TasksDesk } from '@/components/tasks/TasksDesk';
import { TasksPhone } from '@/components/tasks/TasksPhone';

export function TasksBlock() {
  return useIsDesktop() ? <TasksDesk /> : <TasksPhone />;
}
