import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Task, TaskService } from './services/task';

type FilterType = 'all' | 'active' | 'completed';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  tasks: Task[] = [];
  filter: FilterType = 'all';
  searchQuery = '';

  newTitle = '';
  newDescription = '';
  newDueDate = this.getTodayString();

  editingId: number | null = null;
  editTitle = '';
  editDescription = '';
  editDueDate = '';

  isLoading = true;
  isSaving = false;
  errorMessage = '';

  todayLabel = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  }).format(new Date());

  constructor(
    private taskService: TaskService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadTasks();
  }

  get totalCount(): number {
    return this.tasks.length;
  }

  get completedCount(): number {
    return this.tasks.filter(t => t.completed).length;
  }

  get activeCount(): number {
    return this.totalCount - this.completedCount;
  }

  get progressPercent(): number {
    return this.totalCount === 0
      ? 0
      : Math.round((this.completedCount / this.totalCount) * 100);
  }

  get filteredTasks(): Task[] {
    const query = this.searchQuery.trim().toLowerCase();
    return this.tasks.filter(task => {
      const matchesFilter =
        this.filter === 'all' ||
        (this.filter === 'active' && !task.completed) ||
        (this.filter === 'completed' && task.completed);

      const matchesSearch =
        !query ||
        task.title.toLowerCase().includes(query) ||
        (task.description ?? '').toLowerCase().includes(query);

      return matchesFilter && matchesSearch;
    });
  }

  loadTasks(): void {
    this.taskService.getTasks().subscribe({
      next: data => {
        this.tasks = data;
        this.isLoading = false;
        this.errorMessage = '';
        this.cdr.markForCheck();
      },
      error: err => {
        console.error('Failed to load tasks:', err);
        this.isLoading = false;
        this.errorMessage = 'Could not connect to Spring Boot at http://localhost:8080/api/tasks.';
        this.cdr.markForCheck();
      }
    });
  }

  createTask(): void {
    if (!this.newTitle.trim() || this.isSaving) return;
    this.isSaving = true;
    const task: Task = {
      title: this.newTitle.trim(),
      description: this.newDescription.trim(),
      completed: false,
      dueDate: this.newDueDate || this.getTodayString()
    };
    this.taskService.addTask(task).subscribe({
      next: () => {
        this.newTitle = '';
        this.newDescription = '';
        this.newDueDate = this.getTodayString();
        this.isSaving = false;
        this.errorMessage = '';
        this.loadTasks();
      },
      error: err => {
        console.error('Failed to add task:', err);
        this.isSaving = false;
        this.errorMessage = 'Failed to save task. Check IntelliJ console and browser F12 console.';
        this.cdr.markForCheck();
      }
    });
  }

  toggleComplete(task: Task): void {
    const updated: Task = { ...task, completed: !task.completed };
    this.taskService.updateTask(updated).subscribe({
      next: () => {
        task.completed = updated.completed;
        this.cdr.markForCheck();
      },
      error: err => {
        console.error('Failed to update task:', err);
        this.errorMessage = 'Could not update task status.';
        this.cdr.markForCheck();
      }
    });
  }

  startEdit(task: Task): void {
    if (task.id == null) return;
    this.editingId = task.id;
    this.editTitle = task.title;
    this.editDescription = task.description ?? '';
    this.editDueDate = task.dueDate || this.getTodayString();
  }

  cancelEdit(): void {
    this.editingId = null;
  }

  saveEdit(task: Task): void {
    if (!this.editTitle.trim() || task.id == null) return;
    const updated: Task = {
      ...task,
      title: this.editTitle.trim(),
      description: this.editDescription.trim(),
      dueDate: this.editDueDate || this.getTodayString()
    };
    this.taskService.updateTask(updated).subscribe({
      next: () => {
        task.title = updated.title;
        task.description = updated.description;
        task.dueDate = updated.dueDate;
        this.editingId = null;
        this.errorMessage = '';
        this.cdr.markForCheck();
      },
      error: err => {
        console.error('Failed to edit task:', err);
        this.errorMessage = 'Could not save task changes.';
        this.cdr.markForCheck();
      }
    });
  }

  removeTask(id?: number): void {
    if (id == null) return;
    this.taskService.deleteTask(id).subscribe({
      next: () => {
        if (this.editingId === id) {
          this.editingId = null;
        }
        this.loadTasks();
      },
      error: err => {
        console.error('Failed to delete task:', err);
        this.errorMessage = 'Could not delete task.';
        this.cdr.markForCheck();
      }
    });
  }

  clearFilters(): void {
    this.filter = 'all';
    this.searchQuery = '';
  }

  getDueStatus(task: Task): 'completed' | 'overdue' | 'today' | 'upcoming' {
    if (task.completed || !task.dueDate) return 'completed';
    const today = this.getTodayString();
    if (task.dueDate < today) return 'overdue';
    if (task.dueDate === today) return 'today';
    return 'upcoming';
  }

  formatDueDate(dateStr?: string): string {
    if (!dateStr) return 'No date';
    const today = this.getTodayString();
    if (dateStr === today) return 'Today';

    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;

    const target = new Date(parts[0], parts[1] - 1, parts[2]);
    const now = new Date();
    const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((target.getTime() - todayLocal.getTime()) / 86_400_000);

    if (diffDays === 1) return 'Tomorrow';
    if (diffDays === -1) return 'Yesterday';

    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: target.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    }).format(target);
  }

  private getTodayString(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}