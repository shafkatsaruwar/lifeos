import { normalizeExtractedEvents } from '@/lib/eventExtraction';
import { parseCalendarFromCloud, validateTasks, validateProjects, TaskSchema } from '@/lib/validation';

describe('Data Validation', () => {
  describe('TaskSchema', () => {
    const validTask = {
      id: 1,
      title: 'Test Task',
      project: 'Test',
      color: '#625af6',
      due: '2026-07-10',
      priority: 'High',
      focusMinutes: 45,
      energy: 'High',
    };

    it('validates correct task', () => {
      const result = TaskSchema.safeParse(validTask);
      expect(result.success).toBe(true);
    });

    it('rejects missing required fields', () => {
      const { title, ...incomplete } = validTask;
      const result = TaskSchema.safeParse(incomplete);
      expect(result.success).toBe(false);
    });

    it('rejects invalid priority', () => {
      const result = TaskSchema.safeParse({
        ...validTask,
        priority: 'Urgent',
      });
      expect(result.success).toBe(false);
    });

    it('rejects invalid energy level', () => {
      const result = TaskSchema.safeParse({
        ...validTask,
        energy: 'Extreme',
      });
      expect(result.success).toBe(false);
    });

    it('rejects focus minutes out of range', () => {
      expect(TaskSchema.safeParse({ ...validTask, focusMinutes: 1 }).success).toBe(false);
      expect(TaskSchema.safeParse({ ...validTask, focusMinutes: 500 }).success).toBe(false);
    });

    it('allows optional fields', () => {
      const result = TaskSchema.safeParse({
        ...validTask,
        checklist: ['item1', 'item2'],
        checklistProgress: [true, false],
        done: false,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('validateTasks', () => {
    it('validates array of tasks', () => {
      const tasks = [
        {
          id: 1,
          title: 'Task 1',
          project: 'Project',
          color: '#625af6',
          due: '2026-07-10',
          priority: 'High',
          focusMinutes: 45,
          energy: 'High',
        },
      ];
      const result = validateTasks(tasks);
      expect(result.success).toBe(true);
    });

    it('rejects invalid tasks array', () => {
      const result = validateTasks('not an array');
      expect(result.success).toBe(false);
    });

    it('keeps valid tasks when one sibling is invalid', () => {
      const tasks = [
        {
          id: 1,
          title: 'Valid Task',
          project: 'Project',
          color: '#625af6',
          due: '2026-07-10',
          priority: 'High',
          focusMinutes: 45,
          energy: 'High',
        },
        {
          id: 2,
          // Missing required fields — soft-repaired or dropped, must not wipe the list
          title: 'Invalid Task',
        },
      ];
      const result = validateTasks(tasks);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.length).toBeGreaterThanOrEqual(1);
        expect(result.data[0].title).toBe('Valid Task');
      }
    });

    it('accepts Firebase object-map shaped task lists', () => {
      const asMap = {
        0: {
          id: 1,
          title: 'Mapped Task',
          project: 'Project',
          color: '#625af6',
          due: '2026-07-10',
          priority: 'High',
          focusMinutes: 45,
          energy: 'High',
        },
      };
      const result = validateTasks(asMap);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toHaveLength(1);
        expect(result.data[0].title).toBe('Mapped Task');
      }
    });
  });

  describe('validateProjects', () => {
    it('validates correct project', () => {
      const projects = [
        {
          name: 'Test Project',
          kind: 'finishable',
          icon: 'Zap',
          color: '#625af6',
        },
      ];
      const result = validateProjects(projects);
      expect(result.success).toBe(true);
    });

    it('rejects invalid project kind', () => {
      const projects = [
        {
          name: 'Test',
          kind: 'invalid',
          icon: 'Zap',
          color: '#625af6',
        },
      ];
      const result = validateProjects(projects);
      expect(result.success).toBe(false);
    });
  });

  describe('parseCalendarFromCloud', () => {
    const event = { id: '1', title: 'Class', start: '2027-01-11T18:00', source: 'LifeOS', color: '#625af6' };

    it('keeps the fields only the phone uses', () => {
      const weekly = {
        ...event,
        calendarId: 'cal-school',
        repeat: 'weekly',
        repeatUntil: '2027-05-03',
        repeatExceptions: ['2027-01-18'],
      };
      expect(parseCalendarFromCloud([weekly])).toEqual({ events: [weekly], dropped: 0, invalidShape: false });
    });

    it('never loses the calendar over one odd event', () => {
      const { color: _color, ...noColor } = event;
      const parsed = parseCalendarFromCloud([
        event,
        { ...noColor, id: '2' },
        { ...event, id: '3', source: 'Unknown', end: 5 },
        { id: '4', start: '2027-01-12T09:00' },
        { title: 'No id or start' },
        null,
      ]);
      expect(parsed.events.map((item) => item.id)).toEqual(['1', '2', '3', '4']);
      expect(parsed.events[1].color).toBe('#0C758A');
      expect(parsed.events[2]).toMatchObject({ source: 'LifeOS' });
      expect(parsed.events[2].end).toBeUndefined();
      expect(parsed.dropped).toBe(2);
    });

    it('accepts Synapse events and Firebase object maps', () => {
      expect(parseCalendarFromCloud({ 0: event, 2: { ...event, id: '2', source: 'Synapse' } }).events).toHaveLength(2);
    });

    it('reports nonsense instead of calling it an empty calendar', () => {
      expect(parseCalendarFromCloud('oops').invalidShape).toBe(true);
      expect(parseCalendarFromCloud(null).invalidShape).toBe(false);
    });
  });

  it('gives imported events a color', () => {
    expect(normalizeExtractedEvents([{ title: 'Quiz', date: '2027-02-01' }])[0].color).toBeTruthy();
  });
});
