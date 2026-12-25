import test from 'node:test';
import assert from 'node:assert/strict';
import { dataStore, toUuid } from '../lib/dataStore';
import { SUPABASE_SQL_SETUP } from '../lib/supabase';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

test('toUuid produces deterministic valid RFC-4122 v4 UUIDs with zero collisions across catalog IDs', async () => {
  const years = dataStore.getAcademicYears();
  const sems = dataStore.getSemesters();
  const depts = await dataStore.getDepartments();
  const subs = await dataStore.getSubjects();

  const ids = [
    ...years.map((y) => y.id),
    ...sems.map((s) => s.id),
    ...depts.map((d) => d.id),
    ...subs.map((s) => s.id),
  ];

  const mapped = new Set<string>();
  for (const id of ids) {
    const u = toUuid(id);
    assert.match(u, UUID_RE, `Expected valid UUID for ${id}, got ${u}`);
    assert.equal(toUuid(id), u, `Expected deterministic UUID for ${id}`);
    assert.equal(mapped.has(u), false, `Collision detected for ${id} -> ${u}`);
    mapped.add(u);
  }
});

test('All initial subjects satisfy unique (departmentId, semesterId, subjectCode, subjectName) constraint without duplicates', async () => {
  const subs = await dataStore.getSubjects();
  const seen = new Map<string, string>();
  const duplicates: string[] = [];

  for (const s of subs) {
    const key = `${s.departmentId}|${s.semesterId}|${s.subjectCode.trim()}|${s.subjectName.trim()}`;
    if (seen.has(key)) {
      duplicates.push(`${key} (${seen.get(key)} vs ${s.id})`);
    } else {
      seen.set(key, s.id);
    }
  }

  assert.deepEqual(duplicates, [], `Unexpected duplicate subjects: ${duplicates.join(', ')}`);
});

test('SUPABASE_SQL_SETUP includes required tables, paper_code column, composite subject constraint, RPC, and profile backfill', () => {
  for (const table of ['departments', 'academic_years', 'semesters', 'subjects', 'question_papers', 'profiles']) {
    assert.ok(SUPABASE_SQL_SETUP.includes(`public.${table}`), `Missing table ${table}`);
  }
  assert.ok(SUPABASE_SQL_SETUP.includes('paper_code TEXT'));
  assert.ok(SUPABASE_SQL_SETUP.includes('subjects_dept_sem_code_name_key'));
  assert.ok(SUPABASE_SQL_SETUP.includes('increment_download'));
  assert.ok(SUPABASE_SQL_SETUP.includes('handle_new_user'));
  assert.ok(SUPABASE_SQL_SETUP.includes('INSERT INTO public.profiles'));
});
