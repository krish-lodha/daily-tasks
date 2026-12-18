package com.example.dailytaskapi.HabitController;

import com.example.dailytaskapi.Habit.Habit;
import com.example.dailytaskapi.HabitRepository.HabitRepository;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
        import org.springframework.web.server.ResponseStatusException;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/habits")
public class HabitController {

    private final HabitRepository habitRepository;

    public HabitController(HabitRepository habitRepository) {
        this.habitRepository = habitRepository;
    }

    @GetMapping
    public List<Habit> getAllHabits() {
        return habitRepository.findAllByOrderByActiveDescIdDesc();
    }

    @GetMapping("/{id}")
    public Habit getHabitById(@PathVariable Long id) {
        return habitRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Habit not found"));
    }

    @PostMapping
    public ResponseEntity<Habit> createHabit(@RequestBody Habit habit) {
        validateHabit(habit);

        habit.setId(null);
        habit.setName(habit.getName().trim());
        habit.setDescription(trimOrNull(habit.getDescription()));
        habit.setCategory(normalize(habit.getCategory(), "Personal"));
        habit.setFrequency(normalize(habit.getFrequency(), "Daily"));
        habit.setPriority(normalize(habit.getPriority(), "Medium"));
        if (habit.getStartDate() == null) {
            habit.setStartDate(LocalDate.now());
        }
        habit.setTargetDays(habit.getTargetDays() != null && habit.getTargetDays() > 0
                ? habit.getTargetDays() : null);
        habit.setCompletedDates(new HashSet<>());
        habit.setCurrentStreak(0);
        habit.setBestStreak(0);
        habit.setTotalCheckIns(0);
        habit.setLastCompletedDate(null);

        Habit saved = habitRepository.save(habit);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @PutMapping("/{id}")
    public Habit updateHabit(@PathVariable Long id, @RequestBody Habit incoming) {
        validateHabit(incoming);

        Habit existing = habitRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Habit not found"));

        // Update editable fields while preserving completion history
        existing.setName(incoming.getName().trim());
        existing.setDescription(trimOrNull(incoming.getDescription()));
        existing.setCategory(normalize(incoming.getCategory(), "Personal"));
        existing.setFrequency(normalize(incoming.getFrequency(), "Daily"));
        existing.setPriority(normalize(incoming.getPriority(), "Medium"));
        existing.setStartDate(incoming.getStartDate() != null ? incoming.getStartDate() : existing.getStartDate());
        existing.setEndDate(incoming.getEndDate());
        existing.setTargetDays(incoming.getTargetDays() != null && incoming.getTargetDays() > 0
                ? incoming.getTargetDays() : null);
        existing.setActive(incoming.isActive());

        recalculateStats(existing);
        return habitRepository.save(existing);
    }

    @PostMapping("/{id}/toggle")
    public Habit toggleCheckIn(
            @PathVariable Long id,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {

        Habit existing = habitRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Habit not found"));

        LocalDate targetDate = date != null ? date : LocalDate.now();
        if (targetDate.isAfter(LocalDate.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot check in for a future date.");
        }
        if (existing.getStartDate() != null && targetDate.isBefore(existing.getStartDate())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Date is before the habit start date.");
        }
        if (existing.getEndDate() != null && targetDate.isAfter(existing.getEndDate())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Date is after the habit end date.");
        }

        Set<LocalDate> dates = existing.getCompletedDates();
        if (dates == null) {
            dates = new HashSet<>();
            existing.setCompletedDates(dates);
        }

        if (dates.contains(targetDate)) {
            dates.remove(targetDate);
        } else {
            dates.add(targetDate);
        }

        recalculateStats(existing);
        return habitRepository.save(existing);
    }

    @PatchMapping("/{id}/status")
    public Habit updateStatus(@PathVariable Long id, @RequestParam boolean active) {
        Habit existing = habitRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Habit not found"));
        existing.setActive(active);
        return habitRepository.save(existing);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteHabit(@PathVariable Long id) {
        if (!habitRepository.existsById(id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Habit not found");
        }
        habitRepository.deleteById(id);
        return ResponseEntity.noContent().build();
    }

    // ---- Validation & Streak Helpers ----

    private void validateHabit(Habit habit) {
        if (habit.getName() == null || habit.getName().trim().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Habit name is required.");
        }
        LocalDate start = habit.getStartDate() != null ? habit.getStartDate() : LocalDate.now();
        if (habit.getEndDate() != null && habit.getEndDate().isBefore(start)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "End date cannot be before start date.");
        }
    }

    private String normalize(String value, String fallback) {
        return (value == null || value.trim().isEmpty()) ? fallback : value.trim();
    }

    private String trimOrNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private void recalculateStats(Habit habit) {
        Set<LocalDate> dates = habit.getCompletedDates();
        if (dates == null || dates.isEmpty()) {
            habit.setTotalCheckIns(0);
            habit.setLastCompletedDate(null);
            habit.setCurrentStreak(0);
            habit.setBestStreak(0);
            return;
        }
        habit.setTotalCheckIns(dates.size());
        habit.setLastCompletedDate(Collections.max(dates));
        habit.setCurrentStreak(calculateCurrentStreak(dates, habit.getFrequency()));
        habit.setBestStreak(calculateBestStreak(dates, habit.getFrequency()));
    }

    private int calculateCurrentStreak(Set<LocalDate> dates, String frequency) {
        LocalDate today = LocalDate.now();

        if ("Weekly".equalsIgnoreCase(frequency)) {
            Set<LocalDate> weeks = dates.stream()
                    .map(d -> d.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)))
                    .collect(Collectors.toSet());
            LocalDate week = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            if (!weeks.contains(week)) {
                week = week.minusWeeks(1);
            }
            int streak = 0;
            while (weeks.contains(week)) {
                streak++;
                week = week.minusWeeks(1);
            }
            return streak;
        }

        LocalDate cursor = today;
        if (!dates.contains(cursor)) {
            cursor = cursor.minusDays(1);
        }
        LocalDate minDate = Collections.min(dates);
        int streak = 0;
        while (!cursor.isBefore(minDate)) {
            if (dates.contains(cursor)) {
                streak++;
            } else if (isScheduledDay(cursor, frequency)) {
                break;
            }
            cursor = cursor.minusDays(1);
        }
        return streak;
    }

    private int calculateBestStreak(Set<LocalDate> dates, String frequency) {
        if ("Weekly".equalsIgnoreCase(frequency)) {
            List<LocalDate> weeks = dates.stream()
                    .map(d -> d.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)))
                    .distinct()
                    .sorted()
                    .collect(Collectors.toList());
            int best = 1;
            int run = 1;
            for (int i = 1; i < weeks.size(); i++) {
                if (weeks.get(i - 1).plusWeeks(1).equals(weeks.get(i))) {
                    run++;
                } else {
                    run = 1;
                }
                if (run > best) best = run;
            }
            return best;
        }

        List<LocalDate> sorted = new ArrayList<>(dates);
        Collections.sort(sorted);
        int best = 1;
        int run = 1;
        for (int i = 1; i < sorted.size(); i++) {
            if (!hasMissedScheduledDay(sorted.get(i - 1), sorted.get(i), frequency)) {
                run++;
            } else {
                run = 1;
            }
            if (run > best) best = run;
        }
        return best;
    }

    private boolean isScheduledDay(LocalDate date, String frequency) {
        DayOfWeek day = date.getDayOfWeek();
        if ("Weekdays".equalsIgnoreCase(frequency)) {
            return day != DayOfWeek.SATURDAY && day != DayOfWeek.SUNDAY;
        }
        if ("Weekends".equalsIgnoreCase(frequency)) {
            return day == DayOfWeek.SATURDAY || day == DayOfWeek.SUNDAY;
        }
        return true;
    }

    private boolean hasMissedScheduledDay(LocalDate prev, LocalDate curr, String frequency) {
        if (prev.plusDays(1).equals(curr)) return false;
        if ("Daily".equalsIgnoreCase(frequency)) return true;
        if (ChronoUnit.DAYS.between(prev, curr) > 7) return true;

        LocalDate d = prev.plusDays(1);
        while (d.isBefore(curr)) {
            if (isScheduledDay(d, frequency)) return true;
            d = d.plusDays(1);
        }
        return false;
    }
}
