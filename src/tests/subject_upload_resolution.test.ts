import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildSubjectDbPayload,
  matchExistingDepartmentRow,
  matchExistingSubjectRow,
  getExactStoragePath,
  DbDepartmentRow,
  DbSubjectRow,
} from '../lib/dataStore';

test('buildSubjectDbPayload uses subject_code and never emits paper_code', () => {
  const payload = buildSubjectDbPayload(
    {
      departmentId: 'dept-csit',
      semesterId: 'sem-1',
      subjectName: 'Engineering Mathematics I',
      subjectCode: 'MA-101T',
      paperCode: '23031',
      credits: 4,
      category: 'Theory',
      electiveGroup: undefined,
      note: undefined,
    },
    {
      id: '11111111-2222-4333-8444-555555555555',
      departmentId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      semesterId: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff',
    }
  );

  assert.equal(payload.subject_code, 'MA-101T');
  assert.equal('paper_code' in payload, false, 'Must never send paper_code to Supabase subjects table');
  assert.equal(payload.id, '11111111-2222-4333-8444-555555555555');
  assert.equal(payload.department_id, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
  assert.equal(payload.semester_id, 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff');
});

test('buildSubjectDbPayload falls back to paperCode for subject_code when subjectCode is empty', () => {
  const payload = buildSubjectDbPayload(
    {
      departmentId: 'dept-csit',
      semesterId: 'sem-1',
      subjectName: 'Applied Physics',
      subjectCode: '',
      paperCode: 'PH-101T',
      credits: 4,
      category: 'Theory',
    },
    {
      departmentId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      semesterId: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff',
    }
  );

  assert.equal(payload.subject_code, 'PH-101T');
  assert.equal('paper_code' in payload, false);
});

test('matchExistingDepartmentRow reuses existing Supabase department UUIDs by slug, code, or name', () => {
  const dbRows: DbDepartmentRow[] = [
    {
      id: 'd1111111-1111-4111-8111-111111111111',
      name: 'Computer Science and Information Technology',
      slug: 'computer-science-and-information-technology',
      code: 'CSIT',
    },
    {
      id: 'd2222222-2222-4222-8222-222222222222',
      name: 'Electrical Engineering',
      slug: 'electrical-engineering',
      code: 'EE',
    },
  ];

  const matchedBySlug = matchExistingDepartmentRow(
    {
      id: 'dept-csit',
      name: 'CSIT',
      slug: 'computer-science-and-information-technology',
      code: 'CS',
    },
    dbRows
  );
  assert.equal(matchedBySlug?.id, 'd1111111-1111-4111-8111-111111111111');

  const matchedByCode = matchExistingDepartmentRow(
    {
      id: 'dept-ee',
      name: 'Dept of EE',
      slug: 'dept-of-ee',
      code: 'ee',
    },
    dbRows
  );
  assert.equal(matchedByCode?.id, 'd2222222-2222-4222-8222-222222222222');
});

test('matchExistingSubjectRow reuses MA-101T actual Supabase UUID and enforces department isolation', () => {
  const csitDeptUuid = 'd1111111-1111-4111-8111-111111111111';
  const eeDeptUuid = 'd2222222-2222-4222-8222-222222222222';
  const sem1Uuid = 's1111111-1111-4111-8111-111111111111';

  const dbRows: DbSubjectRow[] = [
    {
      id: '99999999-1111-4111-8111-111111111111',
      department_id: csitDeptUuid,
      semester_id: sem1Uuid,
      subject_code: 'MA-101T',
      subject_name: 'Engineering Mathematics I',
    },
    {
      id: '88888888-2222-4222-8222-222222222222',
      department_id: eeDeptUuid,
      semester_id: sem1Uuid,
      subject_code: 'MA-101T',
      subject_name: 'Engineering Mathematics I',
    },
  ];

  // Matches CSIT row's real UUID (never EE row's UUID)
  const csitMatch = matchExistingSubjectRow(
    {
      id: 'sub-csit-sem1-ma101',
      subjectCode: 'ma-101t',
      subjectName: 'Mathematics I',
    },
    csitDeptUuid,
    sem1Uuid,
    dbRows
  );
  assert.equal(csitMatch?.id, '99999999-1111-4111-8111-111111111111');
  assert.equal(csitMatch?.subject_code, 'MA-101T');

  // Must not match across departments when target department has no MA-101T
  const missingDeptMatch = matchExistingSubjectRow(
    {
      id: 'sub-me-sem1-ma101',
      subjectCode: 'MA-101T',
      subjectName: 'Engineering Mathematics I',
    },
    'd3333333-3333-4333-8333-333333333333',
    sem1Uuid,
    dbRows
  );
  assert.equal(missingDeptMatch, undefined);

  // Exact UUID selection always resolves directly to that UUID
  const directUuidMatch = matchExistingSubjectRow(
    {
      id: '88888888-2222-4222-8222-222222222222',
      subjectCode: 'MA-101T',
      subjectName: 'Engineering Mathematics I',
    },
    eeDeptUuid,
    sem1Uuid,
    dbRows
  );
  assert.equal(directUuidMatch?.id, '88888888-2222-4222-8222-222222222222');
});

test('getExactStoragePath handles raw and URL-encoded Supabase pyq-papers URLs', () => {
  assert.equal(
    getExactStoragePath('https://example.supabase.co/storage/v1/object/public/pyq-papers/csit_sem1_ma-101t_2025-26_regular_123.pdf'),
    'csit_sem1_ma-101t_2025-26_regular_123.pdf'
  );
  assert.equal(
    getExactStoragePath('https://example.supabase.co/storage/v1/object/public/pyq-papers/csit%20paper%201.pdf?download=1'),
    'csit paper 1.pdf'
  );
});

test('dataStore.ts never reads or writes the non-existent paper_code column', () => {
  const source = fs.readFileSync('src/lib/dataStore.ts', 'utf8');
  assert.equal(/paper_code\s*:/.test(source), false, 'Found paper_code write property in dataStore.ts');
  assert.equal(/\.paper_code\b/.test(source), false, 'Found paper_code read access in dataStore.ts');
});
