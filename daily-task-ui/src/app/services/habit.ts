import { environment } from '../../environments/environment';
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export type HabitCategory =
  | 'Health'
  | 'Fitness'
  | 'Learning'
  | 'Work'
  | 'Mindfulness'
  | 'Finance'
  | 'Personal'
  | 'Other';

export type HabitFrequency = 'Daily' | 'Weekdays' | 'Weekends' | 'Weekly';
export type HabitPriority = 'Low' | 'Medium' | 'High';

export interface Habit {
  id?: number;
  name: string;
  description?: string | null;
  category: HabitCategory;
  frequency: HabitFrequency;
  priority: HabitPriority;
  startDate: string;
  endDate?: string | null;
  targetDays?: number | null;
  active: boolean;
  currentStreak?: number;
  bestStreak?: number;
  totalCheckIns?: number;
  lastCompletedDate?: string | null;
  completedDates?: string[];
}

@Injectable({ providedIn: 'root' })
export class HabitService {
  private apiUrl = `${environment.apiBaseUrl}/api/habits`;

  constructor(private http: HttpClient) {}

  getHabits(): Observable<Habit[]> {
    return this.http.get<Habit[]>(this.apiUrl);
  }

  addHabit(habit: Habit): Observable<Habit> {
    return this.http.post<Habit>(this.apiUrl, habit);
  }

  updateHabit(id: number, habit: Habit): Observable<Habit> {
    return this.http.put<Habit>(`${this.apiUrl}/${id}`, habit);
  }

  toggleCheckIn(id: number, date?: string): Observable<Habit> {
    let params = new HttpParams();
    if (date) {
      params = params.set('date', date);
    }
    return this.http.post<Habit>(`${this.apiUrl}/${id}/toggle`, {}, { params });
  }

  setActive(id: number, active: boolean): Observable<Habit> {
    const params = new HttpParams().set('active', String(active));
    return this.http.patch<Habit>(`${this.apiUrl}/${id}/status`, {}, { params });
  }

  deleteHabit(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}