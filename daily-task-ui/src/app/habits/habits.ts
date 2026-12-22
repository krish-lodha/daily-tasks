import { environment } from '../../environments/environment';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Habit,
  HabitCategory,
  HabitFrequency,
  HabitPriority,
  HabitService
} from '../services/habit';

type HabitStatusFilter = 'all' | 'active' | 'paused' | 'ended';
type HabitSort = 'newest' | 'streak' | 'priority' | 'endDate';

interface DayCell {
  dateStr: string;
  weekday: string;
  dayNum: number;
  isToday: boolean;
}

@Component({
  selector: 'app-habits',
  imports: [FormsModule],
  templateUrl: './habits.html',
  styleUrl: './habits.css'
})
export class Habits implements OnInit {
  readonly categories: HabitCategory[] = [
    'Health',
    'Fitness',
    'Learning',
    'Work',
    'Mindfulness',
    'Finance',
    'Personal',
    'Other'
  ];
  readonly frequencies: HabitFrequency[] = ['Daily', 'Weekdays', 'Weekends', 'Weekly'];
  readonly priorities: HabitPriority[] = ['Low', 'Medium', 'High'];

  readonly todayStr = this.getTodayString();
  readonly last7Days: DayCell[] = this.buildLast7Days();

  habits: Habit[] = [];
  isLoading = true;
  isSaving = false;
  errorMessage = '';

  // Filters & sorting
  statusFilter: HabitStatusFilter = 'all';
  categoryFilter: 'All' | HabitCategory = 'All';
  searchQuery = '';
  sortBy: HabitSort = 'newest';

  // Form state (used for both Add and Edit)
  showForm = false;
  editingHabitId: number | null = null;
  confirmDeleteId: number | null = null;

  formName = '';
  formDescription = '';
  formCategory: HabitCategory = 'Health';
  formFrequency: HabitFrequency = 'Daily';
  formPriority: HabitPriority = 'Medium';
  formStartDate = this.todayStr;
  formEndDate = '';
  formTargetDays: number | null = 30;
  formActive = true;

  todayLabel = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  }).format(new Date());

  constructor(
    private habitService: HabitService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadHabits();
  }

  // ---- Summary Metrics ----

  get activeHabits(): Habit[] {
    return this.habits.filter(h => h.active && !this.isEnded(h));
  }

  get pausedCount(): number {
    return this.habits.filter(h => !h.active).length;
  }

  get endedCount(): number {
    return this.habits.filter(h => this.isEnded(h)).length;
  }

  get eligibleTodayCount(): number {
    return this.habits.filter(h => this.canCheckInDate(h, this.todayStr)).length;
  }

  get doneTodayCount(): number {
    return this.habits.filter(
      h => this.canCheckInDate(h, this.todayStr) && this.isCompletedOn(h, this.todayStr)
    ).length;
  }

  get todayProgressPercent(): number {
    return this.eligibleTodayCount === 0
      ? 0
      : Math.round((this.doneTodayCount / this.eligibleTodayCount) * 100);
  }

  get topCurrentStreak(): number {
    return this.habits.reduce((max, h) => Math.max(max, h.currentStreak ?? 0), 0);
  }

  get totalAllCheckIns(): number {
    return this.habits.reduce((sum, h) => sum + (h.totalCheckIns ?? 0), 0);
  }

  get filteredHabits(): Habit[] {
    const query = this.searchQuery.trim().toLowerCase();

    const list = this.habits.filter(habit => {
      const ended = this.isEnded(habit);
      const matchesStatus =
        this.statusFilter === 'all' ||
        (this.statusFilter === 'active' && habit.active && !ended) ||
        (this.statusFilter === 'paused' && !habit.active) ||
        (this.statusFilter === 'ended' && ended);

      const matchesCategory =
        this.categoryFilter === 'All' || habit.category === this.categoryFilter;

      const matchesSearch =
        !query ||
        habit.name.toLowerCase().includes(query) ||
        (habit.description ?? '').toLowerCase().includes(query) ||
        habit.category.toLowerCase().includes(query);

      return matchesStatus && matchesCategory && matchesSearch;
    });

    const priorityRank: Record<HabitPriority, number> = {
      High: 3,
      Medium: 2,
      Low: 1
    };

    return [...list].sort((a, b) => {
      if (this.sortBy === 'streak') {
        return (b.currentStreak ?? 0) - (a.currentStreak ?? 0);
      }
      if (this.sortBy === 'priority') {
        return (priorityRank[b.priority] ?? 0) - (priorityRank[a.priority] ?? 0);
      }
      if (this.sortBy === 'endDate') {
        const aEnd = a.endDate ?? '9999-12-31';
        const bEnd = b.endDate ?? '9999-12-31';
        return aEnd.localeCompare(bEnd);
      }
      return (b.id ?? 0) - (a.id ?? 0);
    });
  }

  // ---- API Actions ----

  loadHabits(): void {
    this.habitService.getHabits().subscribe({
      next: data => {
        this.habits = data;
        this.isLoading = false;
        this.errorMessage = '';
        if (data.length === 0) {
          this.showForm = true;
        }
        this.cdr.markForCheck();
      },
      error: err => {
        console.error('Failed to load habits:', err);
        this.isLoading = false;
        this.errorMessage = `Could not connect to Spring Boot at ${environment.apiBaseUrl}/api/habits.`;
        this.cdr.markForCheck();
      }
    });
  }

  openNewForm(): void {
    this.resetForm();
    this.showForm = true;
  }

  startEdit(habit: Habit): void {
    if (habit.id == null) return;
    this.editingHabitId = habit.id;
    this.formName = habit.name;
    this.formDescription = habit.description ?? '';
    this.formCategory = habit.category;
    this.formFrequency = habit.frequency;
    this.formPriority = habit.priority;
    this.formStartDate = habit.startDate || this.todayStr;
    this.formEndDate = habit.endDate ?? '';
    this.formTargetDays = habit.targetDays ?? null;
    this.formActive = habit.active;
    this.showForm = true;
    this.errorMessage = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  cancelForm(): void {
    this.resetForm();
    this.showForm = this.habits.length === 0;
  }

  saveHabit(): void {
    if (!this.formName.trim() || this.isSaving) return;

    const start = this.formStartDate || this.todayStr;
    const end = this.formEndDate.trim() ? this.formEndDate.trim() : null;
    if (end && end < start) {
      this.errorMessage = 'End date cannot be earlier than start date.';
      this.cdr.markForCheck();
      return;
    }

    const payload: Habit = {
      name: this.formName.trim(),
      description: this.formDescription.trim() || null,
      category: this.formCategory,
      frequency: this.formFrequency,
      priority: this.formPriority,
      startDate: start,
      endDate: end,
      targetDays:
        this.formTargetDays != null && this.formTargetDays > 0
          ? Math.round(this.formTargetDays)
          : null,
      active: this.formActive
    };

    this.isSaving = true;
    this.errorMessage = '';

    const request$ =
      this.editingHabitId != null
        ? this.habitService.updateHabit(this.editingHabitId, payload)
        : this.habitService.addHabit(payload);

    request$.subscribe({
      next: () => {
        this.isSaving = false;
        this.resetForm();
        this.showForm = false;
        this.loadHabits();
      },
      error: err => {
        console.error('Failed to save habit:', err);
        this.isSaving = false;
        this.errorMessage = 'Failed to save habit. Verify Spring Boot is running and check the console.';
        this.cdr.markForCheck();
      }
    });
  }

  toggleDay(habit: Habit, dateStr: string): void {
    if (habit.id == null || !this.canCheckInDate(habit, dateStr)) return;

    this.habitService.toggleCheckIn(habit.id, dateStr).subscribe({
      next: updated => {
        this.replaceHabit(updated);
      },
      error: err => {
        console.error('Failed to toggle check-in:', err);
        this.errorMessage = 'Could not update habit check-in.';
        this.cdr.markForCheck();
      }
    });
  }

  togglePause(habit: Habit): void {
    if (habit.id == null) return;
    this.habitService.setActive(habit.id, !habit.active).subscribe({
      next: updated => {
        this.replaceHabit(updated);
      },
      error: err => {
        console.error('Failed to update habit status:', err);
        this.errorMessage = 'Could not pause/resume habit.';
        this.cdr.markForCheck();
      }
    });
  }

  deleteHabit(id?: number): void {
    if (id == null) return;
    this.habitService.deleteHabit(id).subscribe({
      next: () => {
        this.confirmDeleteId = null;
        if (this.editingHabitId === id) {
          this.resetForm();
          this.showForm = false;
        }
        this.loadHabits();
      },
      error: err => {
        console.error('Failed to delete habit:', err);
        this.errorMessage = 'Could not delete habit.';
        this.cdr.markForCheck();
      }
    });
  }

  clearFilters(): void {
    this.statusFilter = 'all';
    this.categoryFilter = 'All';
    this.searchQuery = '';
    this.sortBy = 'newest';
  }

  // ---- Display Helpers ----

  isCompletedOn(habit: Habit, dateStr: string): boolean {
    return (habit.completedDates ?? []).includes(dateStr);
  }

  isEnded(habit: Habit): boolean {
    return !!habit.endDate && habit.endDate < this.todayStr;
  }

  isUpcoming(habit: Habit): boolean {
    return !!habit.startDate && habit.startDate > this.todayStr;
  }

  canCheckInDate(habit: Habit, dateStr: string): boolean {
    if (!habit.active) return false;
    if (dateStr > this.todayStr) return false;
    if (habit.startDate && dateStr < habit.startDate) return false;
    if (habit.endDate && dateStr > habit.endDate) return false;
    return true;
  }

  isDayScheduled(dateStr: string, frequency: HabitFrequency): boolean {
    const d = this.parseLocalDate(dateStr);
    if (!d) return true;
    const dow = d.getDay();
    if (frequency === 'Weekdays') return dow !== 0 && dow !== 6;
    if (frequency === 'Weekends') return dow === 0 || dow === 6;
    return true;
  }

  getTodayButtonLabel(habit: Habit): string {
    if (!habit.active) return 'Paused';
    if (this.isEnded(habit)) return 'Ended';
    if (this.isUpcoming(habit)) return `Starts ${this.formatShortDate(habit.startDate)}`;
    return this.isCompletedOn(habit, this.todayStr) ? 'Done Today' : 'Check In';
  }

  getGoalTarget(habit: Habit): number | null {
    if (habit.targetDays && habit.targetDays > 0) {
      return habit.targetDays;
    }
    if (!habit.endDate || !habit.startDate) {
      return null;
    }
    return this.countScheduledInRange(habit.startDate, habit.endDate, habit.frequency);
  }

  getGoalPercent(habit: Habit): number {
    const target = this.getGoalTarget(habit);
    if (!target || target <= 0) return 0;
    return Math.min(100, Math.round(((habit.totalCheckIns ?? 0) / target) * 100));
  }

  getDateRangeLabel(habit: Habit): string {
    const start = this.formatShortDate(habit.startDate);
    if (!habit.endDate) return `${start} → Ongoing`;
    return `${start} → ${this.formatShortDate(habit.endDate)}`;
  }

  getCategoryClass(category: HabitCategory): string {
    return category.toLowerCase();
  }

  getStreakUnit(frequency: HabitFrequency): string {
    return frequency === 'Weekly' ? 'wk' : 'd';
  }

  formatShortDate(dateStr?: string | null): string {
    if (!dateStr) return 'No date';
    const d = this.parseLocalDate(dateStr);
    if (!d) return dateStr;
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
    }).format(d);
  }

  private replaceHabit(updated: Habit): void {
    this.habits = this.habits.map(h => (h.id === updated.id ? updated : h));
    this.errorMessage = '';
    this.cdr.markForCheck();
  }

  private resetForm(): void {
    this.editingHabitId = null;
    this.formName = '';
    this.formDescription = '';
    this.formCategory = 'Health';
    this.formFrequency = 'Daily';
    this.formPriority = 'Medium';
    this.formStartDate = this.todayStr;
    this.formEndDate = '';
    this.formTargetDays = 30;
    this.formActive = true;
  }

  private countScheduledInRange(startStr: string, endStr: string, freq: HabitFrequency): number | null {
    const start = this.parseLocalDate(startStr);
    const end = this.parseLocalDate(endStr);
    if (!start || !end || end < start) return null;

    const totalDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    if (freq === 'Daily') return totalDays;
    if (freq === 'Weekly') return Math.max(1, Math.ceil(totalDays / 7));

    if (totalDays > 3660) {
      return Math.max(1, Math.round(totalDays * (freq === 'Weekdays' ? 5 / 7 : 2 / 7)));
    }

    let count = 0;
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    while (cursor <= end) {
      const dow = cursor.getDay();
      if (freq === 'Weekdays' && dow !== 0 && dow !== 6) count++;
      if (freq === 'Weekends' && (dow === 0 || dow === 6)) count++;
      cursor.setDate(cursor.getDate() + 1);
    }
    return Math.max(1, count);
  }

  private buildLast7Days(): DayCell[] {
    const cells: DayCell[] = [];
    const now = new Date();
    const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const dateStr = this.toDateString(d);
      cells.push({
        dateStr,
        weekday: weekdayFmt.format(d).slice(0, 2),
        dayNum: d.getDate(),
        isToday: offset === 0
      });
    }
    return cells;
  }

  private parseLocalDate(dateStr: string): Date | null {
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  private getTodayString(): string {
    return this.toDateString(new Date());
  }

  private toDateString(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}