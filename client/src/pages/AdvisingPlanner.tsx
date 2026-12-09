import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import {
  Star, Lock, Unlock, ChevronLeft, ChevronRight, Printer,
  BookmarkPlus, BookmarkCheck, X, RefreshCw, Trash2,
  ClipboardList, ChevronDown, ChevronUp, Calendar,
} from "lucide-react";

// ═══════════════════════════════════════════════════════
//  TYPES
// ═══════════════════════════════════════════════════════

interface TimeSlot { day: string; start: string; end: string; room: string }

interface Section {
  code: string;
  courseCode: string;
  title: string;
  faculty: string;
  facultyInitials: string;
  timeSlots: TimeSlot[];
}

interface Course {
  code: string;
  title: string;
  sections: Section[];
  selected: boolean;
  favouriteFaculty: string[];
  lockedSection: string | null;
  expanded: boolean;
}

interface Score {
  bestMatch: number;
  gap: number;
  finishAt: number;
  days: number;
}

interface Routine {
  id: string;
  sections: Section[];
  score: Score;
}

type SortMode = "bestMatch" | "smallestGap" | "finishEarly" | "fewestDays";
type TimePref = "any" | "morning" | "lateMorning" | "afternoon";

interface Prefs {
  timePref: TimePref;
  noGap: boolean;
  preferredDays: string[];
}

// ═══════════════════════════════════════════════════════
//  CONSTANTS
// ═══════════════════════════════════════════════════════

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

const COLORS = [
  { bg: "rgba(139,92,246,0.85)", border: "#8b5cf6", light: "rgba(139,92,246,0.15)" },
  { bg: "rgba(20,184,166,0.85)", border: "#14b8a6", light: "rgba(20,184,166,0.15)" },
  { bg: "rgba(59,130,246,0.85)", border: "#3b82f6", light: "rgba(59,130,246,0.15)" },
  { bg: "rgba(245,158,11,0.85)", border: "#f59e0b", light: "rgba(245,158,11,0.15)" },
  { bg: "rgba(236,72,153,0.85)", border: "#ec4899", light: "rgba(236,72,153,0.15)" },
  { bg: "rgba(16,185,129,0.85)", border: "#10b981", light: "rgba(16,185,129,0.15)" },
  { bg: "rgba(249,115,22,0.85)", border: "#f97316", light: "rgba(249,115,22,0.15)" },
];

const SORT_LABELS: Record<SortMode, string> = {
  bestMatch: "Best Match",
  smallestGap: "Smallest Gap",
  finishEarly: "Finish Early",
  fewestDays: "Fewest Days",
};

// ═══════════════════════════════════════════════════════
//  UTILS
// ═══════════════════════════════════════════════════════

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

function overlap(a: TimeSlot, b: TimeSlot): boolean {
  if (a.day !== b.day) return false;
  return toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);
}

function conflict(a: Section, b: Section): boolean {
  return a.timeSlots.some(x => b.timeSlots.some(y => overlap(x, y)));
}

function matchTime(s: Section, pref: TimePref): boolean {
  if (pref === "any") return true;
  return s.timeSlots.every(ts => {
    const st = toMin(ts.start);
    if (pref === "morning") return st < 11 * 60;
    if (pref === "lateMorning") return st >= 10 * 60 && st < 13 * 60;
    if (pref === "afternoon") return st >= 12 * 60;
    return true;
  });
}

function cartesian<T>(arrays: T[][]): T[][] {
  return arrays.reduce<T[][]>(
    (acc, arr) => acc.flatMap(combo => arr.map(item => [...combo, item])),
    [[]]
  );
}

function sectionKey(r: Routine) {
  return r.sections.map(s => s.code).sort().join(",");
}

// ═══════════════════════════════════════════════════════
//  PARSER
// ═══════════════════════════════════════════════════════

function parseAdvisingData(raw: string): Section[] {
  const lines = raw.split("\n").map(l => l.trim()).filter(Boolean);
  const codeRe = /^[A-Z]{2,4}\d{3}(\.\d+)?$/;
  const tsRe = /^(SUN|MON|TUE|WED|THU|FRI|SAT)\s*#\s*(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})\s*@\s*(.+)$/;
  const numRe = /^\d+$/;

  let i = lines.findIndex(l => codeRe.test(l));
  if (i < 0) return [];

  const sections: Section[] = [];

  while (i < lines.length) {
    if (!codeRe.test(lines[i])) { i++; continue; }

    const code = lines[i++];
    if (i >= lines.length) break;
    const title = lines[i++];
    if (i >= lines.length) break;
    if (numRe.test(lines[i])) i++; // skip credits
    if (i >= lines.length) break;
    const faculty = lines[i++];
    if (i >= lines.length) break;
    if (numRe.test(lines[i])) i++; // skip available

    const timeSlots: TimeSlot[] = [];
    while (i < lines.length && tsRe.test(lines[i])) {
      const m = lines[i++].match(tsRe)!;
      timeSlots.push({ day: m[1], start: m[2], end: m[3], room: m[4].trim() });
    }

    // skip advisingType + note lines
    while (i < lines.length && !codeRe.test(lines[i])) i++;

    if (timeSlots.length === 0) continue;

    const courseCode = code.match(/^([A-Z]{2,4}\d{3})/)![1];
    const facultyInitials = (faculty.match(/^\[([^\]]+)\]/) ?? [])[1] ?? faculty;

    sections.push({ code, courseCode, title, faculty, facultyInitials, timeSlots });
  }

  return sections;
}

function groupIntoCourses(sections: Section[]): Course[] {
  const map = new Map<string, Course>();
  for (const s of sections) {
    if (!map.has(s.courseCode)) {
      map.set(s.courseCode, {
        code: s.courseCode, title: s.title, sections: [],
        selected: true, favouriteFaculty: [], lockedSection: null, expanded: false,
      });
    }
    map.get(s.courseCode)!.sections.push(s);
  }
  return [...map.values()];
}

// ═══════════════════════════════════════════════════════
//  ALGORITHM
// ═══════════════════════════════════════════════════════

function computeScore(sections: Section[], courses: Course[]): Score {
  let bestMatch = 0;
  for (const s of sections) {
    const c = courses.find(x => x.code === s.courseCode);
    if (c?.favouriteFaculty.includes(s.facultyInitials)) bestMatch++;
  }

  let gap = 0;
  for (const day of DAYS) {
    const slots = sections
      .flatMap(s => s.timeSlots.filter(ts => ts.day === day))
      .sort((a, b) => toMin(a.start) - toMin(b.start));
    for (let i = 1; i < slots.length; i++)
      gap += toMin(slots[i].start) - toMin(slots[i - 1].end);
  }

  const allEnds = sections.flatMap(s => s.timeSlots.map(ts => toMin(ts.end)));
  const finishAt = allEnds.length ? Math.max(...allEnds) : 0;
  const days = new Set(sections.flatMap(s => s.timeSlots.map(ts => ts.day))).size;

  return { bestMatch, gap, finishAt, days };
}

function sortRoutines(routines: Routine[], sortBy: SortMode): Routine[] {
  return [...routines].sort((a, b) => {
    switch (sortBy) {
      case "bestMatch":  return b.score.bestMatch - a.score.bestMatch || a.score.gap - b.score.gap;
      case "smallestGap": return a.score.gap - b.score.gap || b.score.bestMatch - a.score.bestMatch;
      case "finishEarly": return a.score.finishAt - b.score.finishAt || a.score.gap - b.score.gap;
      case "fewestDays":  return a.score.days - b.score.days || b.score.bestMatch - a.score.bestMatch;
    }
  });
}

function buildRoutines(courses: Course[], prefs: Prefs, sortBy: SortMode): Routine[] | "tooMany" {
  const selected = courses.filter(c => c.selected);
  if (!selected.length) return [];

  const sectionSets = selected.map(c => {
    if (c.lockedSection) {
      const locked = c.sections.find(s => s.code === c.lockedSection);
      return locked ? [locked] : c.sections;
    }
    const filtered = c.sections.filter(s => matchTime(s, prefs.timePref));
    return filtered.length ? filtered : c.sections;
  });

  const total = sectionSets.reduce((a, s) => a * s.length, 1);
  if (total > 150000) return "tooMany";

  const combos = cartesian(sectionSets).filter(combo => {
    for (let i = 0; i < combo.length; i++)
      for (let j = i + 1; j < combo.length; j++)
        if (conflict(combo[i], combo[j])) return false;
    return true;
  });

  const routines: Routine[] = combos.map((sections, idx) => ({
    id: `r-${idx}`,
    sections,
    score: computeScore(sections, selected),
  }));

  return sortRoutines(routines, sortBy);
}

// ═══════════════════════════════════════════════════════
//  WEEK CALENDAR
// ═══════════════════════════════════════════════════════

const HOUR_PX = 56;
const CAL_START = 8 * 60;
const CAL_END = 19 * 60;
const CAL_H = ((CAL_END - CAL_START) / 60) * HOUR_PX;

function WeekCalendar({
  routine,
  colorMap,
}: {
  routine: Routine;
  colorMap: Map<string, (typeof COLORS)[0]>;
}) {
  const activeDays = DAYS.filter(d =>
    routine.sections.some(s => s.timeSlots.some(ts => ts.day === d))
  );

  const hourLabels = Array.from(
    { length: (CAL_END - CAL_START) / 60 },
    (_, i) => `${String(CAL_START / 60 + i).padStart(2, "0")}:00`
  );

  return (
    <div style={{ overflowX: "auto" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `44px ${activeDays.map(() => "1fr").join(" ")}`,
          minWidth: activeDays.length * 90 + 44,
        }}
      >
        {/* Header row */}
        <div />
        {activeDays.map(d => (
          <div
            key={d}
            style={{
              textAlign: "center",
              padding: "5px 0",
              fontSize: 11,
              fontWeight: 700,
              color: "hsl(var(--muted-foreground))",
              borderBottom: "1px solid hsl(var(--border))",
              letterSpacing: "0.06em",
            }}
          >
            {d}
          </div>
        ))}

        {/* Time axis */}
        <div style={{ position: "relative", height: CAL_H }}>
          {hourLabels.map((label, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                top: i * HOUR_PX - 7,
                right: 4,
                fontSize: 9,
                color: "hsl(var(--muted-foreground))",
                lineHeight: 1,
                userSelect: "none",
              }}
            >
              {label}
            </div>
          ))}
        </div>

        {/* Day columns */}
        {activeDays.map(day => (
          <div
            key={day}
            style={{
              position: "relative",
              height: CAL_H,
              borderLeft: "1px solid hsl(var(--border) / 0.5)",
            }}
          >
            {/* Grid lines */}
            {hourLabels.map((_, i) => (
              <div
                key={i}
                style={{
                  position: "absolute",
                  top: i * HOUR_PX,
                  left: 0,
                  right: 0,
                  borderTop: `1px solid hsl(var(--border) / ${i === 0 ? "0.8" : "0.3"})`,
                  pointerEvents: "none",
                }}
              />
            ))}

            {/* Class blocks */}
            {routine.sections.flatMap(section =>
              section.timeSlots
                .filter(ts => ts.day === day)
                .map((ts, ti) => {
                  const top = ((toMin(ts.start) - CAL_START) / 60) * HOUR_PX;
                  const height = Math.max(
                    ((toMin(ts.end) - toMin(ts.start)) / 60) * HOUR_PX - 3,
                    20
                  );
                  const color = colorMap.get(section.courseCode) ?? COLORS[0];
                  return (
                    <div
                      key={`${section.code}-${ti}`}
                      title={`${section.code}\n${section.faculty}\n${ts.start}–${ts.end}\n${ts.room}`}
                      style={{
                        position: "absolute",
                        top,
                        left: 2,
                        right: 2,
                        height,
                        background: color.bg,
                        border: `1.5px solid ${color.border}`,
                        borderRadius: 6,
                        padding: "3px 5px",
                        overflow: "hidden",
                        cursor: "default",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: "white",
                          lineHeight: 1.2,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {section.code}
                      </div>
                      {height > 32 && (
                        <div style={{ fontSize: 9, color: "rgba(255,255,255,0.8)", lineHeight: 1.2 }}>
                          {ts.start}–{ts.end}
                        </div>
                      )}
                      {height > 46 && (
                        <div style={{ fontSize: 9, color: "rgba(255,255,255,0.65)", lineHeight: 1.2 }}>
                          {ts.room}
                        </div>
                      )}
                    </div>
                  );
                })
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  DATA MODAL
// ═══════════════════════════════════════════════════════

function DataModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (courses: Course[]) => void;
}) {
  const [raw, setRaw] = useState("");
  const preview = raw.trim() ? groupIntoCourses(parseAdvisingData(raw)) : [];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.65)",
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        style={{
          background: "hsl(var(--card))",
          border: "1px solid hsl(var(--border))",
          borderRadius: 16,
          width: "100%",
          maxWidth: 760,
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "15px 20px",
            borderBottom: "1px solid hsl(var(--border))",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: "hsl(var(--foreground))" }}>
              Paste Advising Data
            </div>
            <div style={{ fontSize: 12, color: "hsl(var(--muted-foreground))", marginTop: 2 }}>
              Copy all text from SEU UM Portal advising page and paste below.
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "hsl(var(--muted-foreground))",
              padding: 4,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            flex: 1,
            overflow: "hidden",
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 0,
          }}
        >
          <div
            style={{
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 8,
              borderRight: "1px solid hsl(var(--border))",
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, color: "hsl(var(--foreground))" }}>
              Raw Input
            </div>
            <textarea
              value={raw}
              onChange={e => setRaw(e.target.value)}
              placeholder={"Code\nTitle\nCredits\nFaculty\nAvailable\nSUN # 08:30 ~ 09:50 @ SEU333\n..."}
              style={{
                flex: 1,
                minHeight: 280,
                padding: 10,
                borderRadius: 8,
                fontSize: 11,
                background: "hsl(var(--background))",
                border: "1px solid hsl(var(--border))",
                color: "hsl(var(--foreground))",
                fontFamily: "monospace",
                resize: "none",
                lineHeight: 1.5,
              }}
            />
          </div>

          {/* Preview */}
          <div style={{ padding: 16, overflowY: "auto" }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: "hsl(var(--foreground))",
                marginBottom: 8,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span>Detected</span>
              {preview.length > 0 && (
                <span
                  style={{
                    fontSize: 11,
                    color: "hsl(var(--primary))",
                    fontWeight: 700,
                  }}
                >
                  {preview.length} Courses ·{" "}
                  {preview.reduce((a, c) => a + c.sections.length, 0)} Sections
                </span>
              )}
            </div>
            {preview.length === 0 ? (
              <div
                style={{
                  color: "hsl(var(--muted-foreground))",
                  fontSize: 12,
                  textAlign: "center",
                  paddingTop: 40,
                }}
              >
                Paste data on the left to preview detected courses.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {preview.map((c, ci) => (
                  <div
                    key={c.code}
                    style={{
                      padding: "8px 12px",
                      borderRadius: 8,
                      background: "hsl(var(--background))",
                      border: `1px solid ${COLORS[ci % COLORS.length].border}`,
                      borderLeft: `3px solid ${COLORS[ci % COLORS.length].border}`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: COLORS[ci % COLORS.length].border,
                      }}
                    >
                      {c.code}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "hsl(var(--muted-foreground))",
                        marginTop: 2,
                      }}
                    >
                      {c.title}
                    </div>
                    <div style={{ marginTop: 4, display: "flex", flexWrap: "wrap", gap: 3 }}>
                      {c.sections.map(s => (
                        <span
                          key={s.code}
                          style={{
                            fontSize: 10,
                            padding: "1px 6px",
                            borderRadius: 4,
                            background: COLORS[ci % COLORS.length].light,
                            color: COLORS[ci % COLORS.length].border,
                            fontWeight: 600,
                          }}
                        >
                          {s.code.split(".")[1] ? `.${s.code.split(".")[1]}` : s.code}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: "1px solid hsl(var(--border))",
            display: "flex",
            justifyContent: "flex-end",
            gap: 10,
          }}
        >
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              if (preview.length > 0) onSave(preview);
            }}
            disabled={preview.length === 0}
          >
            Save & Load ({preview.reduce((a, c) => a + c.sections.length, 0)} sections)
          </Button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  MAIN PAGE
// ═══════════════════════════════════════════════════════

export default function AdvisingPlanner() {
  const [tab, setTab] = useState<"routine" | "compare" | "saved">("routine");
  const [showModal, setShowModal] = useState(false);
  const [courses, setCourses] = useState<Course[]>([]);
  const [prefs, setPrefs] = useState<Prefs>({
    timePref: "any",
    noGap: false,
    preferredDays: [],
  });
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [sortBy, setSortBy] = useState<SortMode>("bestMatch");
  const [building, setBuilding] = useState(false);
  const [tooMany, setTooMany] = useState(false);
  const [compareIdxs, setCompareIdxs] = useState<[number, number]>([0, 1]);
  const [savedRoutines, setSavedRoutines] = useState<Routine[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("seu-advising-saved") ?? "[]");
    } catch {
      return [];
    }
  });

  const colorMap = new Map(courses.map((c, i) => [c.code, COLORS[i % COLORS.length]]));
  const currentRoutine = routines[currentIdx];

  const isSaved = useCallback(
    (r: Routine) => savedRoutines.some(s => sectionKey(s) === sectionKey(r)),
    [savedRoutines]
  );

  // ── Course Mutations ──

  function handleDataSave(newCourses: Course[]) {
    setCourses(newCourses);
    setRoutines([]);
    setTooMany(false);
    setShowModal(false);
  }

  function toggleSelected(code: string) {
    setCourses(prev => prev.map(c => c.code === code ? { ...c, selected: !c.selected } : c));
  }

  function toggleFav(courseCode: string, initials: string) {
    setCourses(prev =>
      prev.map(c => {
        if (c.code !== courseCode) return c;
        const favs = c.favouriteFaculty.includes(initials)
          ? c.favouriteFaculty.filter(f => f !== initials)
          : [...c.favouriteFaculty, initials];
        return { ...c, favouriteFaculty: favs };
      })
    );
  }

  function toggleLock(courseCode: string, sectionCode: string) {
    setCourses(prev =>
      prev.map(c => {
        if (c.code !== courseCode) return c;
        return {
          ...c,
          lockedSection: c.lockedSection === sectionCode ? null : sectionCode,
        };
      })
    );
  }

  function toggleExpand(code: string) {
    setCourses(prev => prev.map(c => c.code === code ? { ...c, expanded: !c.expanded } : c));
  }

  // ── Build ──

  function handleBuild() {
    setBuilding(true);
    setTooMany(false);
    setTimeout(() => {
      const result = buildRoutines(courses, prefs, sortBy);
      if (result === "tooMany") {
        setTooMany(true);
        setRoutines([]);
      } else {
        setRoutines(result);
        setCurrentIdx(0);
      }
      setBuilding(false);
    }, 20);
  }

  function handleSortChange(newSort: SortMode) {
    setSortBy(newSort);
    setRoutines(prev => sortRoutines(prev, newSort));
    setCurrentIdx(0);
  }

  // ── Save ──

  function saveRoutine(r: Routine) {
    if (isSaved(r)) return;
    const updated = [...savedRoutines, r];
    setSavedRoutines(updated);
    localStorage.setItem("seu-advising-saved", JSON.stringify(updated));
  }

  function removeSaved(idx: number) {
    const updated = savedRoutines.filter((_, i) => i !== idx);
    setSavedRoutines(updated);
    localStorage.setItem("seu-advising-saved", JSON.stringify(updated));
  }

  // ── Prefs helpers ──

  function toggleDay(day: string) {
    setPrefs(p => ({
      ...p,
      preferredDays: p.preferredDays.includes(day)
        ? p.preferredDays.filter(d => d !== day)
        : [...p.preferredDays, day],
    }));
  }

  // ════════════════════════════════════════════
  //  RENDER
  // ════════════════════════════════════════════

  const btnBase: React.CSSProperties = {
    padding: "6px 10px",
    borderRadius: 7,
    background: "hsl(var(--background))",
    border: "1px solid hsl(var(--border))",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "hsl(var(--muted-foreground))",
    transition: "background 0.15s",
  };

  return (
    <div style={{ minHeight: "100vh", background: "hsl(var(--background))" }}>
      {/* ── Top Nav ── */}
      <header
        style={{
          borderBottom: "1px solid hsl(var(--border))",
          background: "hsl(var(--card))",
          position: "sticky",
          top: 0,
          zIndex: 50,
        }}
      >
        <div
          style={{
            maxWidth: 1400,
            margin: "0 auto",
            padding: "0 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            height: 54,
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <span style={{ fontWeight: 800, fontSize: 15, color: "hsl(var(--foreground))", whiteSpace: "nowrap" }}>
              <span style={{ color: "hsl(var(--primary))" }}>SEU</span> Advising Planner
            </span>

            {/* Tabs */}
            <div style={{ display: "flex", gap: 2 }}>
              {(["routine", "compare", "saved"] as const).map(t => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  style={{
                    padding: "5px 14px",
                    borderRadius: 7,
                    fontSize: 13,
                    fontWeight: 500,
                    background: tab === t ? "hsl(var(--primary))" : "transparent",
                    color: tab === t ? "white" : "hsl(var(--muted-foreground))",
                    border: "none",
                    cursor: "pointer",
                    transition: "all 0.15s",
                  }}
                >
                  {t === "saved"
                    ? `Saved (${savedRoutines.length})`
                    : t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <Button
            size="sm"
            onClick={() => setShowModal(true)}
            style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}
          >
            <ClipboardList size={13} />
            Advising Data
          </Button>
        </div>
      </header>

      {/* ════════════════ ROUTINE TAB ════════════════ */}
      {tab === "routine" && (
        <div
          style={{
            display: "flex",
            maxWidth: 1400,
            margin: "0 auto",
            padding: 16,
            gap: 14,
            alignItems: "flex-start",
          }}
        >
          {/* ── Left Panel ── */}
          <div
            style={{
              width: 288,
              flexShrink: 0,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              position: "sticky",
              top: 70,
              maxHeight: "calc(100vh - 86px)",
              overflowY: "auto",
              paddingRight: 2,
            }}
          >
            {/* Build Button */}
            <button
              onClick={handleBuild}
              disabled={building || courses.filter(c => c.selected).length === 0}
              style={{
                width: "100%",
                padding: "13px 0",
                borderRadius: 10,
                fontWeight: 800,
                fontSize: 14,
                background:
                  courses.filter(c => c.selected).length === 0
                    ? "hsl(var(--muted))"
                    : "linear-gradient(135deg, hsl(var(--primary)), hsl(262 83% 42%))",
                color:
                  courses.filter(c => c.selected).length === 0
                    ? "hsl(var(--muted-foreground))"
                    : "white",
                border: "none",
                cursor: courses.filter(c => c.selected).length === 0 ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                boxShadow:
                  courses.filter(c => c.selected).length > 0
                    ? "0 4px 20px hsl(var(--primary) / 0.3)"
                    : "none",
              }}
            >
              <RefreshCw
                size={14}
                style={{
                  animation: building ? "ap-spin 0.8s linear infinite" : "none",
                }}
              />
              {building ? "Building…" : routines.length ? "Re-Build Routine" : "Build Routine"}
            </button>

            {/* Preferences */}
            <div
              style={{
                background: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 10,
                padding: 14,
              }}
            >
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: "hsl(var(--muted-foreground))",
                  letterSpacing: "0.1em",
                  marginBottom: 12,
                }}
              >
                PREFERENCES
              </div>

              {/* Time Slot */}
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  marginBottom: 7,
                  color: "hsl(var(--foreground))",
                }}
              >
                Time Slot
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 5,
                  marginBottom: 14,
                }}
              >
                {(
                  [
                    ["any", "Any Time"],
                    ["morning", "Morning"],
                    ["lateMorning", "Late Morning"],
                    ["afternoon", "Afternoon"],
                  ] as [TimePref, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => setPrefs(p => ({ ...p, timePref: val }))}
                    style={{
                      padding: "7px 4px",
                      borderRadius: 7,
                      fontSize: 11,
                      fontWeight: 600,
                      background:
                        prefs.timePref === val
                          ? "hsl(var(--primary))"
                          : "hsl(var(--background))",
                      color:
                        prefs.timePref === val ? "white" : "hsl(var(--foreground))",
                      border: `1px solid ${prefs.timePref === val ? "hsl(var(--primary))" : "hsl(var(--border))"}`,
                      cursor: "pointer",
                      transition: "all 0.15s",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Time Gap */}
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  marginBottom: 7,
                  color: "hsl(var(--foreground))",
                }}
              >
                Time Gap
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 5,
                  marginBottom: 14,
                }}
              >
                {(
                  [
                    [true, "No Gap", "#f59e0b"],
                    [false, "No Problem", null],
                  ] as [boolean, string, string | null][]
                ).map(([val, label, activeColor]) => (
                  <button
                    key={label}
                    onClick={() => setPrefs(p => ({ ...p, noGap: val }))}
                    style={{
                      padding: "7px 4px",
                      borderRadius: 7,
                      fontSize: 11,
                      fontWeight: 600,
                      background:
                        prefs.noGap === val
                          ? activeColor ?? "hsl(var(--primary))"
                          : "hsl(var(--background))",
                      color: prefs.noGap === val ? "white" : "hsl(var(--foreground))",
                      border: `1px solid ${prefs.noGap === val ? "transparent" : "hsl(var(--border))"}`,
                      cursor: "pointer",
                      transition: "all 0.15s",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Preferred Days */}
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  marginBottom: 7,
                  color: "hsl(var(--foreground))",
                }}
              >
                Preferred Days
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                {DAYS.map(d => {
                  const active = prefs.preferredDays.includes(d);
                  return (
                    <button
                      key={d}
                      onClick={() => toggleDay(d)}
                      style={{
                        padding: "5px 9px",
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: 700,
                        background: active
                          ? "hsl(var(--primary))"
                          : "hsl(var(--background))",
                        color: active ? "white" : "hsl(var(--muted-foreground))",
                        border: `1px solid ${active ? "hsl(var(--primary))" : "hsl(var(--border))"}`,
                        cursor: "pointer",
                        transition: "all 0.15s",
                      }}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Courses */}
            <div
              style={{
                background: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 10,
                padding: 14,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    color: "hsl(var(--muted-foreground))",
                    letterSpacing: "0.1em",
                  }}
                >
                  COURSES ({courses.filter(c => c.selected).length}/{courses.length})
                </span>
                {courses.length > 0 && (
                  <button
                    onClick={() => setShowModal(true)}
                    style={{
                      fontSize: 11,
                      color: "hsl(var(--primary))",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    Edit
                  </button>
                )}
              </div>

              {courses.length === 0 ? (
                <div
                  style={{
                    textAlign: "center",
                    padding: "20px 0",
                    color: "hsl(var(--muted-foreground))",
                    fontSize: 12,
                  }}
                >
                  Click "Advising Data" above to paste your data.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  {courses.map((course, ci) => {
                    const color = COLORS[ci % COLORS.length];
                    const uniqueFaculties = [
                      ...new Set(course.sections.map(s => s.facultyInitials)),
                    ];

                    return (
                      <div key={course.code}>
                        {/* Course header */}
                        <div
                          style={{
                            background: course.selected ? color.light : "hsl(var(--background))",
                            border: `1px solid ${course.selected ? color.border : "hsl(var(--border))"}`,
                            borderRadius: 8,
                            padding: "8px 10px",
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            cursor: "pointer",
                          }}
                          onClick={() => toggleExpand(course.code)}
                        >
                          <input
                            type="checkbox"
                            checked={course.selected}
                            onChange={e => {
                              e.stopPropagation();
                              toggleSelected(course.code);
                            }}
                            onClick={e => e.stopPropagation()}
                            style={{ accentColor: color.border, cursor: "pointer", flexShrink: 0 }}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: "hsl(var(--foreground))",
                              }}
                            >
                              {course.code}
                            </div>
                            <div
                              style={{
                                fontSize: 10,
                                color: "hsl(var(--muted-foreground))",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {course.sections.length} sections
                            </div>
                          </div>
                          {course.lockedSection && (
                            <Lock size={10} style={{ color: "hsl(var(--primary))", flexShrink: 0 }} />
                          )}
                          {course.expanded ? (
                            <ChevronUp size={12} style={{ color: "hsl(var(--muted-foreground))", flexShrink: 0 }} />
                          ) : (
                            <ChevronDown size={12} style={{ color: "hsl(var(--muted-foreground))", flexShrink: 0 }} />
                          )}
                        </div>

                        {/* Expanded content */}
                        {course.expanded && (
                          <div
                            style={{
                              marginTop: 3,
                              padding: "2px 4px 4px",
                              display: "flex",
                              flexDirection: "column",
                              gap: 3,
                            }}
                          >
                            {/* Favourite Faculty */}
                            <div
                              style={{
                                fontSize: 10,
                                color: "hsl(var(--muted-foreground))",
                                padding: "4px 6px 2px",
                              }}
                            >
                              Favourite Faculty
                            </div>
                            <div
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: 4,
                                padding: "0 4px 6px",
                              }}
                            >
                              {uniqueFaculties.map(initials => {
                                const isFav = course.favouriteFaculty.includes(initials);
                                return (
                                  <button
                                    key={initials}
                                    onClick={() => toggleFav(course.code, initials)}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 3,
                                      padding: "3px 7px",
                                      borderRadius: 5,
                                      fontSize: 10,
                                      fontWeight: 600,
                                      background: isFav
                                        ? "rgba(245,158,11,0.15)"
                                        : "hsl(var(--background))",
                                      color: isFav ? "#b45309" : "hsl(var(--muted-foreground))",
                                      border: `1px solid ${isFav ? "#f59e0b" : "hsl(var(--border))"}`,
                                      cursor: "pointer",
                                    }}
                                  >
                                    <Star
                                      size={8}
                                      fill={isFav ? "#b45309" : "none"}
                                      strokeWidth={2}
                                    />
                                    [{initials}]
                                  </button>
                                );
                              })}
                            </div>

                            {/* Sections */}
                            {course.sections.map(section => {
                              const locked = course.lockedSection === section.code;
                              return (
                                <div
                                  key={section.code}
                                  style={{
                                    padding: "7px 9px",
                                    borderRadius: 7,
                                    background: locked
                                      ? "hsl(var(--primary) / 0.08)"
                                      : "hsl(var(--background))",
                                    border: `1px solid ${locked ? "hsl(var(--primary))" : "hsl(var(--border))"}`,
                                    fontSize: 10,
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      marginBottom: 3,
                                    }}
                                  >
                                    <div>
                                      <span
                                        style={{
                                          fontWeight: 700,
                                          color: "hsl(var(--foreground))",
                                        }}
                                      >
                                        {section.code}
                                      </span>
                                      <span
                                        style={{
                                          color: course.favouriteFaculty.includes(
                                            section.facultyInitials
                                          )
                                            ? "#b45309"
                                            : "hsl(var(--muted-foreground))",
                                          marginLeft: 5,
                                        }}
                                      >
                                        [{section.facultyInitials}]
                                        {course.favouriteFaculty.includes(section.facultyInitials) && " ★"}
                                      </span>
                                    </div>
                                    <button
                                      onClick={() => toggleLock(course.code, section.code)}
                                      title={locked ? "Unlock section" : "Lock this section"}
                                      style={{
                                        background: "none",
                                        border: "none",
                                        cursor: "pointer",
                                        color: locked
                                          ? "hsl(var(--primary))"
                                          : "hsl(var(--muted-foreground))",
                                        padding: 2,
                                      }}
                                    >
                                      {locked ? <Lock size={10} /> : <Unlock size={10} />}
                                    </button>
                                  </div>
                                  {section.timeSlots.map((ts, ti) => (
                                    <div
                                      key={ti}
                                      style={{ color: color.border, lineHeight: 1.6, fontWeight: 600 }}
                                    >
                                      {ts.day} · {ts.start}–{ts.end} · {ts.room}
                                    </div>
                                  ))}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ── Right Panel ── */}
          <div style={{ flex: 1, minWidth: 0 }}>
            {routines.length === 0 ? (
              /* Empty State */
              <div
                style={{
                  background: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 14,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  minHeight: 440,
                  gap: 14,
                  padding: 48,
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: "50%",
                    background: "hsl(var(--primary) / 0.12)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Calendar size={26} style={{ color: "hsl(var(--primary))" }} />
                </div>
                <div>
                  <div
                    style={{
                      fontWeight: 800,
                      fontSize: 17,
                      color: "hsl(var(--foreground))",
                      marginBottom: 6,
                    }}
                  >
                    Ready to Plan Your Routine
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: "hsl(var(--muted-foreground))",
                      maxWidth: 320,
                    }}
                  >
                    {courses.length === 0
                      ? "Paste your advising data first, select courses, then click Build Routine."
                      : "Select your courses and preferences on the left, then click Build Routine."}
                  </div>
                </div>
                {tooMany && (
                  <div
                    style={{
                      background: "hsl(0 85% 60% / 0.1)",
                      border: "1px solid hsl(0 85% 60% / 0.4)",
                      color: "hsl(0 72% 51%)",
                      padding: "10px 16px",
                      borderRadius: 8,
                      fontSize: 12,
                      maxWidth: 360,
                    }}
                  >
                    Too many combinations to generate. Try locking some sections or reducing selected courses.
                  </div>
                )}
                <Button
                  onClick={handleBuild}
                  disabled={courses.filter(c => c.selected).length === 0}
                  style={{
                    padding: "10px 28px",
                    fontWeight: 700,
                    fontSize: 14,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <RefreshCw size={14} />
                  Build Routine
                </Button>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {/* Controls bar */}
                <div
                  style={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 12,
                    padding: "10px 14px",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  {/* Prev */}
                  <button
                    onClick={() => setCurrentIdx(i => Math.max(0, i - 1))}
                    disabled={currentIdx === 0}
                    style={{ ...btnBase, opacity: currentIdx === 0 ? 0.4 : 1 }}
                  >
                    <ChevronLeft size={15} />
                  </button>

                  {/* Counter */}
                  <span
                    style={{
                      padding: "5px 14px",
                      borderRadius: 7,
                      background: "hsl(var(--primary))",
                      color: "white",
                      fontSize: 12,
                      fontWeight: 800,
                      whiteSpace: "nowrap",
                    }}
                  >
                    Routine {currentIdx + 1} / {routines.length}
                  </span>

                  {/* Next */}
                  <button
                    onClick={() => setCurrentIdx(i => Math.min(routines.length - 1, i + 1))}
                    disabled={currentIdx === routines.length - 1}
                    style={{
                      ...btnBase,
                      opacity: currentIdx === routines.length - 1 ? 0.4 : 1,
                    }}
                  >
                    <ChevronRight size={15} />
                  </button>

                  {/* Sort */}
                  <select
                    value={sortBy}
                    onChange={e => handleSortChange(e.target.value as SortMode)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 7,
                      background: "hsl(var(--background))",
                      border: "1px solid hsl(var(--border))",
                      color: "hsl(var(--foreground))",
                      fontSize: 12,
                      cursor: "pointer",
                      fontWeight: 500,
                    }}
                  >
                    {(Object.keys(SORT_LABELS) as SortMode[]).map(k => (
                      <option key={k} value={k}>
                        {SORT_LABELS[k]}
                      </option>
                    ))}
                  </select>

                  <div style={{ flex: 1 }} />

                  {/* Score chips */}
                  {currentRoutine && (
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <span
                        title="Days with class"
                        style={{
                          fontSize: 11,
                          padding: "3px 8px",
                          borderRadius: 5,
                          background: "hsl(var(--primary) / 0.1)",
                          color: "hsl(var(--primary))",
                          fontWeight: 700,
                        }}
                      >
                        {currentRoutine.score.days}d
                      </span>
                      <span
                        title="Favourite faculty matched"
                        style={{
                          fontSize: 11,
                          padding: "3px 8px",
                          borderRadius: 5,
                          background: "rgba(245,158,11,0.1)",
                          color: "#b45309",
                          fontWeight: 700,
                        }}
                      >
                        ★{currentRoutine.score.bestMatch}
                      </span>
                      <span
                        title="Total gap minutes"
                        style={{
                          fontSize: 11,
                          padding: "3px 8px",
                          borderRadius: 5,
                          background: "hsl(var(--muted))",
                          color: "hsl(var(--muted-foreground))",
                          fontWeight: 700,
                        }}
                      >
                        {currentRoutine.score.gap}m gap
                      </span>
                    </div>
                  )}

                  {/* Save */}
                  <button
                    onClick={() => currentRoutine && saveRoutine(currentRoutine)}
                    disabled={!currentRoutine || isSaved(currentRoutine)}
                    title={isSaved(currentRoutine!) ? "Already saved" : "Save this routine"}
                    style={{
                      ...btnBase,
                      color: currentRoutine && isSaved(currentRoutine)
                        ? "hsl(var(--primary))"
                        : "hsl(var(--muted-foreground))",
                      opacity: !currentRoutine || isSaved(currentRoutine) ? 0.6 : 1,
                    }}
                  >
                    {currentRoutine && isSaved(currentRoutine) ? (
                      <BookmarkCheck size={15} />
                    ) : (
                      <BookmarkPlus size={15} />
                    )}
                  </button>

                  {/* Print */}
                  <button
                    onClick={() => window.print()}
                    title="Print"
                    style={btnBase}
                  >
                    <Printer size={15} />
                  </button>
                </div>

                {/* Calendar */}
                <div
                  style={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 12,
                    padding: 16,
                  }}
                >
                  {currentRoutine && (
                    <WeekCalendar routine={currentRoutine} colorMap={colorMap} />
                  )}
                </div>

                {/* Section detail cards */}
                {currentRoutine && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))",
                      gap: 8,
                    }}
                  >
                    {currentRoutine.sections.map(s => {
                      const color = colorMap.get(s.courseCode) ?? COLORS[0];
                      return (
                        <div
                          key={s.code}
                          style={{
                            background: "hsl(var(--card))",
                            border: "1px solid hsl(var(--border))",
                            borderLeft: `3px solid ${color.border}`,
                            borderRadius: 8,
                            padding: "9px 12px",
                          }}
                        >
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 800,
                              color: "hsl(var(--foreground))",
                            }}
                          >
                            {s.code}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: "hsl(var(--muted-foreground))",
                              margin: "2px 0",
                              lineHeight: 1.3,
                            }}
                          >
                            {s.title}
                          </div>
                          <div style={{ fontSize: 10, color: "hsl(var(--muted-foreground))" }}>
                            {s.faculty}
                          </div>
                          {s.timeSlots.map((ts, ti) => (
                            <div
                              key={ti}
                              style={{
                                fontSize: 10,
                                color: color.border,
                                fontWeight: 700,
                                marginTop: 4,
                              }}
                            >
                              {ts.day} · {ts.start}–{ts.end}
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════════════════ COMPARE TAB ════════════════ */}
      {tab === "compare" && (
        <div style={{ maxWidth: 1400, margin: "0 auto", padding: 16 }}>
          {routines.length < 2 ? (
            <div
              style={{
                textAlign: "center",
                padding: 80,
                color: "hsl(var(--muted-foreground))",
                fontSize: 14,
              }}
            >
              Build at least 2 routines to compare them side by side.
            </div>
          ) : (
            <div>
              {/* Selector row */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
                {([0, 1] as const).map(side => (
                  <div key={side}>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: "hsl(var(--muted-foreground))",
                        marginBottom: 5,
                        letterSpacing: "0.06em",
                      }}
                    >
                      {side === 0 ? "LEFT" : "RIGHT"}
                    </div>
                    <select
                      value={compareIdxs[side]}
                      onChange={e => {
                        const v = Number(e.target.value);
                        setCompareIdxs(prev =>
                          side === 0 ? [v, prev[1]] : [prev[0], v]
                        );
                      }}
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: 8,
                        background: "hsl(var(--card))",
                        border: "1px solid hsl(var(--primary))",
                        color: "hsl(var(--foreground))",
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {routines.map((r, i) => (
                        <option key={i} value={i}>
                          Routine {i + 1} — {r.score.days}d, ★{r.score.bestMatch}, {r.score.gap}m gap
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {/* Side by side calendars */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                {compareIdxs.map((idx, side) => (
                  <div
                    key={side}
                    style={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 12,
                      padding: 16,
                    }}
                  >
                    <div
                      style={{
                        marginBottom: 12,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 800,
                          color: "hsl(var(--primary))",
                        }}
                      >
                        Routine {idx + 1}
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 7px",
                            borderRadius: 4,
                            background: "hsl(var(--primary)/0.1)",
                            color: "hsl(var(--primary))",
                            fontWeight: 700,
                          }}
                        >
                          {routines[idx]?.score.days}d
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 7px",
                            borderRadius: 4,
                            background: "rgba(245,158,11,0.1)",
                            color: "#b45309",
                            fontWeight: 700,
                          }}
                        >
                          ★{routines[idx]?.score.bestMatch}
                        </span>
                      </div>
                    </div>
                    {routines[idx] && (
                      <WeekCalendar routine={routines[idx]} colorMap={colorMap} />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ════════════════ SAVED TAB ════════════════ */}
      {tab === "saved" && (
        <div style={{ maxWidth: 1400, margin: "0 auto", padding: 16 }}>
          {savedRoutines.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: 80,
                color: "hsl(var(--muted-foreground))",
                fontSize: 14,
              }}
            >
              No saved routines yet. Build a routine and click the{" "}
              <BookmarkPlus size={14} style={{ verticalAlign: "middle" }} /> icon to save it.
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(380px, 1fr))",
                gap: 16,
              }}
            >
              {savedRoutines.map((routine, idx) => (
                <div
                  key={idx}
                  style={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 12,
                    padding: 16,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 800,
                          color: "hsl(var(--foreground))",
                        }}
                      >
                        Saved Routine {idx + 1}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 7px",
                          borderRadius: 4,
                          background: "hsl(var(--primary)/0.1)",
                          color: "hsl(var(--primary))",
                          fontWeight: 700,
                        }}
                      >
                        {routine.score.days}d
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 7px",
                          borderRadius: 4,
                          background: "rgba(245,158,11,0.1)",
                          color: "#b45309",
                          fontWeight: 700,
                        }}
                      >
                        ★{routine.score.bestMatch}
                      </span>
                    </div>
                    <button
                      onClick={() => removeSaved(idx)}
                      title="Remove saved routine"
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "hsl(var(--muted-foreground))",
                        display: "flex",
                        alignItems: "center",
                        padding: 4,
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <WeekCalendar routine={routine} colorMap={colorMap} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ════════════════ DATA MODAL ════════════════ */}
      {showModal && (
        <DataModal onClose={() => setShowModal(false)} onSave={handleDataSave} />
      )}

      <style>{`
        @keyframes ap-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @media print {
          header { display: none !important; }
        }
      `}</style>
    </div>
  );
}
