import { environment } from '../environments/environment';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Habits } from './habits/habits';
import { Task, TaskService } from './services/task';

type FilterType = 'all' | 'active' | 'completed';
type ThemeType = 'light' | 'dark' | 'cream';
type ActiveTab = 'tasks' | 'habits';
type DueStatus = 'completed' | 'overdue' | 'today' | 'tomorrow' | 'upcoming';

@Component({
  selector: 'app-root',
  imports: [FormsModule, Habits],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  theme: ThemeType = this.readSavedTheme();
  activeTab: ActiveTab = this.readSavedTab();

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
    day: 'numeric',
    year: 'numeric'
  }).format(new Date());

  constructor(
    private taskService: TaskService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadTasks();
  }

  setTab(tab: ActiveTab): void {
    this.activeTab = tab;
    try {
      localStorage.setItem('daily-tasks-active-tab', tab);
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  setTheme(next: ThemeType): void {
    this.theme = next;
    try {
      localStorage.setItem('daily-tasks-theme', next);
    } catch {
      // Ignore storage errors in restricted environments
    }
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
        this.errorMessage = `Could not connect to Spring Boot at ${environment.apiBaseUrl}/api/tasks.`;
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

  getDueStatus(task: Task): DueStatus {
    if (task.completed) return 'completed';
    if (!task.dueDate) return 'upcoming';

    const diff = this.getDayOffset(task.dueDate);
    if (diff === null) return 'upcoming';
    if (diff < 0) return 'overdue';
    if (diff === 0) return 'today';
    if (diff === 1) return 'tomorrow';
    return 'upcoming';
  }

  getDueBadgeLabel(task: Task): string {
    if (task.completed) {
      return this.theme === 'dark' ? 'Done' : 'Completed';
    }
    if (!task.dueDate) return 'No date';

    const diff = this.getDayOffset(task.dueDate);
    if (diff === null) return task.dueDate;
    if (diff < 0) return 'Overdue';
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';

    const [y, m, d] = task.dueDate.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: target.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
    }).format(target);
  }

  private getDayOffset(dateStr: string): number | null {
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    const now = new Date();
    const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const target = new Date(parts[0], parts[1] - 1, parts[2]);
    return Math.round((target.getTime() - todayLocal.getTime()) / 86_400_000);
  }

  private getTodayString(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private readSavedTheme(): ThemeType {
    try {
      const saved = localStorage.getItem('daily-tasks-theme');
      if (saved === 'light' || saved === 'dark' || saved === 'cream') {
        return saved;
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
    return 'light';
  }

  private readSavedTab(): ActiveTab {
    try {
      return localStorage.getItem('daily-tasks-active-tab') === 'habits'
        ? 'habits'
        : 'tasks';
    } catch {
      return 'tasks';
    }
  }
}