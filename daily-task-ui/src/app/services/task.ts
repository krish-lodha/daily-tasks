import { environment } from '../../environments/environment';
import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { Observable } from "rxjs";

export interface Task {
  id?: number;
  title: string;
  description: string;
  completed: boolean;
  dueDate: string;
}

@Injectable({ providedIn: 'root' })
export class TaskService {
  private apiUrl = `${environment.apiBaseUrl}/api/tasks`;

  constructor(private http: HttpClient) {}

  getTasks(): Observable<Task[]> { return this.http.get<Task[]>(this.apiUrl); }
  addTask(task: Task): Observable<Task> { return this.http.post<Task>(this.apiUrl, task); }
  updateTask(task: Task): Observable<Task> { return this.http.put<Task>(`${this.apiUrl}/${task.id}`, task); }
  deleteTask(id: number): Observable<void> { return this.http.delete<void>(`${this.apiUrl}/${id}`); }
}
