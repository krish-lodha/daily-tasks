package com.example.dailytaskapi.HabitRepository;

import com.example.dailytaskapi.Habit.Habit;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface HabitRepository extends JpaRepository<Habit, Long> {
    List<Habit> findAllByOrderByActiveDescIdDesc();
}