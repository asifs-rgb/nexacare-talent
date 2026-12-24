import { useCallback, useEffect, useState } from 'react';
import { ApiFailure, get, patch, post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Empty, ErrorBox, PageHead, Status } from '../components/bi';
import { money, when } from '../lib/format';

interface Course {
  id: string;
  title: string;
  status: string;
  category: string | null;
  priceAmount: string | null;
  priceCurrency: string;
  enrollments: number;
  batches: number;
  modules: number;
}

interface Student {
  id: string;
  studentNo: string;
  name: string;
  phone: string | null;
  email: string | null;
  enrollments: number;
}

interface Enrollment {
  id: string;
  status: string;
  progressPct: number;
  enrolledAt: string;
  student: { id: string; name: string; studentNo: string };
  course: { id: string; title: string };
  certificate: { serial: string } | null;
}

type Tab = 'courses' | 'students' | 'enrollments';

export function Lms() {
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>('courses');
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [showCourse, setShowCourse] = useState(false);
  const [showStudent, setShowStudent] = useState(false);
  const [showEnroll, setShowEnroll] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [c, s, e] = await Promise.all([
        can('courses.view') ? get<Course[]>('/lms/courses') : Promise.resolve([]),
        can('students.view') ? get<Student[]>('/lms/students') : Promise.resolve([]),
        can('students.view', 'courses.view') || can('students.view') ? get<Enrollment[]>('/lms/enrollments') : Promise.resolve([]),
      ]);
      setCourses(c);
      setStudents(s);
      setEnrollments(e);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not load learning data.');
    } finally {
      setLoaded(true);
    }
  }, [can]);

  useEffect(() => {
    void load();
  }, [load]);

  const setProgress = async (enrollment: Enrollment, pct: number) => {
    try {
      await patch(`/lms/enrollments/${enrollment.id}/progress`, { progressPct: pct });
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not update progress.');
    }
  };

  return (
    <>
      <PageHead
        title="Learning & admissions"
        subtitle="Courses, students and enrolments. Completing a course at 100% issues a verifiable certificate."
        actions={
          <>
            {tab === 'courses' && can('courses.manage') ? (
              <button className="btn primary" onClick={() => setShowCourse(true)}>
                Add course
              </button>
            ) : null}
            {tab === 'students' && can('students.manage') ? (
              <button className="btn primary" onClick={() => setShowStudent(true)}>
                Add student
              </button>
            ) : null}
            {tab === 'enrollments' && (can('admissions.manage') || can('students.manage')) ? (
              <button className="btn primary" onClick={() => setShowEnroll(true)}>
                Enrol a student
              </button>
            ) : null}
          </>
        }
      />

      <ErrorBox error={error} />

      <div className="tabs">
        <button className={`tab ${tab === 'courses' ? 'active' : ''}`} onClick={() => setTab('courses')}>
          Courses ({courses.length})
        </button>
        <button className={`tab ${tab === 'students' ? 'active' : ''}`} onClick={() => setTab('students')}>
          Students ({students.length})
        </button>
        <button className={`tab ${tab === 'enrollments' ? 'active' : ''}`} onClick={() => setTab('enrollments')}>
          Enrolments ({enrollments.length})
        </button>
      </div>

      {tab === 'courses' ? (
        <div className="card">
          <div className="table-wrap">
            {courses.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Category</th>
                    <th className="num">Price</th>
                    <th>Status</th>
                    <th className="num">Enrolments</th>
                  </tr>
                </thead>
                <tbody>
                  {courses.map((c) => (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 600 }}>{c.title}</td>
                      <td>{c.category ?? '—'}</td>
                      <td className="num">{c.priceAmount ? money(c.priceAmount, c.priceCurrency) : '—'}</td>
                      <td>
                        <Status value={c.status} />
                      </td>
                      <td className="num">{c.enrollments}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>{loaded ? 'No courses yet.' : 'Loading…'}</Empty>
            )}
          </div>
        </div>
      ) : null}

      {tab === 'students' ? (
        <div className="card">
          <div className="table-wrap">
            {students.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Number</th>
                    <th>Contact</th>
                    <th className="num">Enrolments</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => (
                    <tr key={s.id}>
                      <td style={{ fontWeight: 600 }}>{s.name}</td>
                      <td className="mono">{s.studentNo}</td>
                      <td className="muted small">{s.phone ?? s.email ?? '—'}</td>
                      <td className="num">{s.enrollments}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>{loaded ? 'No students yet.' : 'Loading…'}</Empty>
            )}
          </div>
        </div>
      ) : null}

      {tab === 'enrollments' ? (
        <div className="card">
          <div className="table-wrap">
            {enrollments.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Course</th>
                    <th>Status</th>
                    <th className="num">Progress</th>
                    <th>Certificate</th>
                    <th>Enrolled</th>
                  </tr>
                </thead>
                <tbody>
                  {enrollments.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{e.student.name}</div>
                        <div className="muted small mono">{e.student.studentNo}</div>
                      </td>
                      <td>{e.course.title}</td>
                      <td>
                        <Status value={e.status} />
                      </td>
                      <td className="num">{e.progressPct}%</td>
                      <td>
                        {e.certificate ? (
                          <span className="mono small">{e.certificate.serial}</span>
                        ) : can('students.manage', 'courses.manage') ? (
                          <div className="row">
                            {[25, 50, 75, 100].map((pct) => (
                              <button key={pct} className="btn sm" onClick={() => void setProgress(e, pct)}>
                                {pct}%
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="muted small">{when(e.enrolledAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>{loaded ? 'No enrolments yet.' : 'Loading…'}</Empty>
            )}
          </div>
        </div>
      ) : null}

      {showCourse ? <CreateCourse onClose={() => setShowCourse(false)} onCreated={() => void load()} /> : null}
      {showStudent ? <CreateStudent onClose={() => setShowStudent(false)} onCreated={() => void load()} /> : null}
      {showEnroll ? (
        <CreateEnrollment courses={courses} students={students} onClose={() => setShowEnroll(false)} onCreated={() => void load()} />
      ) : null}
    </>
  );
}

function CreateCourse({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ title: '', categoryName: '', priceAmount: '', durationHours: '', description: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/lms/courses', {
        title: form.title,
        categoryName: form.categoryName || undefined,
        description: form.description || undefined,
        priceAmount: form.priceAmount ? Number(form.priceAmount) : undefined,
        durationHours: form.durationHours ? Number(form.durationHours) : undefined,
        publish: true,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not create the course.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Add course</h2>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="card-body stack" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="grid cols-2">
            <div className="field">
              <label className="label">Title *</label>
              <input className="input" value={form.title} onChange={set('title')} required />
            </div>
            <div className="field">
              <label className="label">Category</label>
              <input className="input" value={form.categoryName} onChange={set('categoryName')} placeholder="e.g. Full Stack Development" />
            </div>
            <div className="field">
              <label className="label">Price (INR)</label>
              <input className="input" type="number" min={0} value={form.priceAmount} onChange={set('priceAmount')} />
            </div>
            <div className="field">
              <label className="label">Duration (hours)</label>
              <input className="input" type="number" min={0} value={form.durationHours} onChange={set('durationHours')} />
            </div>
          </div>
          <div className="field">
            <label className="label">Description</label>
            <textarea className="textarea" rows={3} value={form.description} onChange={set('description')} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              Save course
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateStudent({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', source: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/lms/students', {
        fullName: form.fullName,
        phone: form.phone || undefined,
        email: form.email || undefined,
        source: form.source || undefined,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not create the student.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Add student</h2>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="card-body stack" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="grid cols-2">
            <div className="field">
              <label className="label">Full name *</label>
              <input className="input" value={form.fullName} onChange={set('fullName')} required />
            </div>
            <div className="field">
              <label className="label">Phone</label>
              <input className="input" value={form.phone} onChange={set('phone')} />
            </div>
            <div className="field">
              <label className="label">Email</label>
              <input className="input" type="email" value={form.email} onChange={set('email')} />
            </div>
            <div className="field">
              <label className="label">Source</label>
              <input className="input" value={form.source} onChange={set('source')} placeholder="crm, walk-in…" />
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              Save student
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateEnrollment({
  courses,
  students,
  onClose,
  onCreated,
}: {
  courses: Course[];
  students: Student[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [studentId, setStudentId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/lms/enrollments', { studentId, courseId });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not enrol the student.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Enrol a student</h2>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="card-body stack" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="field">
            <label className="label">Student *</label>
            <select className="select" value={studentId} onChange={(e) => setStudentId(e.target.value)} required>
              <option value="">Choose…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.studentNo})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label">Course *</label>
            <select className="select" value={courseId} onChange={(e) => setCourseId(e.target.value)} required>
              <option value="">Choose…</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy || !studentId || !courseId}>
              Enrol
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
