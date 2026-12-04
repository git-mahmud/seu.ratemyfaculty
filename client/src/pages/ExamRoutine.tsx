import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CalendarDays, Search, Download, X, Clock, AlertTriangle } from "lucide-react";

export default function ExamRoutine() {
  const [input, setInput] = useState("");
  const [chips, setChips] = useState<string[]>([]);
  const [searched, setSearched] = useState(false);

  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ["/api/routine/settings"],
    queryFn: async () => {
      const res = await fetch("/api/routine/settings");
      if (!res.ok) throw new Error("Failed to fetch settings");
      return res.json();
    },
  });

  const { data: routineData, isLoading: dataLoading, refetch } = useQuery({
    queryKey: ["/api/routine/data"],
    queryFn: async () => {
      const res = await fetch("/api/routine/data");
      if (!res.ok) throw new Error("Failed to fetch routine data");
      return res.json();
    },
    enabled: false,
  });

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (["Enter", ",", " "].includes(e.key)) {
      e.preventDefault();
      const val = input.trim().toUpperCase();
      if (val && !chips.includes(val)) setChips(prev => [...prev, val]);
      setInput("");
    }
  };

  const removeChip = (chip: string) => setChips(prev => prev.filter(c => c !== chip));

  const handleFind = () => {
    setSearched(true);
    refetch();
  };

  const allRows: Record<string, string>[] = routineData?.rows || [];

  const filteredRows = chips.length === 0 ? [] : allRows.filter(row => {
    const courseCode = (row["course code"] || row["coursecode"] || row["course"] || "").toUpperCase();
    return chips.some(chip => courseCode === chip);
  });

  const foundChips = chips.filter(chip =>
    allRows.some(row => {
      const courseCode = (row["course code"] || row["coursecode"] || row["course"] || "").toUpperCase();
      return courseCode.includes(chip);
    })
  );

  const notFoundChips = chips.filter(chip => !foundChips.includes(chip));

  const handleDownloadPDF = () => {
    const rows = filteredRows;
    const label = settings?.routineLabel || "Exam Routine";
    const semester = settings?.semester || "";

    const tableRows = rows.map((row, i) => {
      const bg = i % 2 === 0 ? "#ffffff" : "#f5f3ff";
      return `<tr style="background:${bg}">
        <td style="padding:10px 14px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#374151">${row["date"] || "—"}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#374151">${row["time"] || "—"}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e5e7eb;font-size:13px;font-weight:700;color:#6366f1">${row["course code"] || row["coursecode"] || "—"}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#374151">${row["course name"] || row["coursename"] || "—"}</td>
      </tr>`;
    }).join("");

    const html = `<!DOCTYPE html>
<html>
<head>
  <title>SEU Exam Routine - ${label}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #fff; color: #111; }
    .header { background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 32px 40px; color: white; }
    .header h1 { font-size: 26px; font-weight: 800; letter-spacing: -0.5px; margin-bottom: 4px; }
    .header p { font-size: 13px; opacity: 0.85; margin-top: 4px; }
    .badge { display: inline-block; background: rgba(255,255,255,0.2); border-radius: 20px; padding: 4px 14px; font-size: 12px; font-weight: 600; margin-top: 10px; }
    .body { padding: 32px 40px; }
    .meta { display: flex; gap: 24px; margin-bottom: 24px; }
    .meta-item { background: #f5f3ff; border: 1px solid #e0d9ff; border-radius: 10px; padding: 12px 18px; }
    .meta-item .label { font-size: 11px; font-weight: 600; color: #7c3aed; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 2px; }
    .meta-item .value { font-size: 14px; font-weight: 700; color: #1f2937; }
    table { width: 100%; border-collapse: collapse; border-radius: 10px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
    thead tr { background: linear-gradient(135deg, #6366f1, #8b5cf6); }
    thead th { padding: 12px 14px; text-align: left; color: white; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
    .warning { margin-top: 28px; background: #fffbeb; border: 1px solid #fcd34d; border-radius: 10px; padding: 14px 18px; display: flex; gap: 10px; align-items: flex-start; }
    .warning-icon { font-size: 16px; flex-shrink: 0; margin-top: 1px; }
    .warning p { font-size: 12px; color: #92400e; line-height: 1.6; }
    .footer { margin-top: 32px; padding-top: 16px; border-top: 1px solid #e5e7eb; display: flex; justify-content: space-between; align-items: center; }
    .footer p { font-size: 11px; color: #9ca3af; }
    .footer .brand { font-size: 12px; font-weight: 700; color: #6366f1; }
  </style>
</head>
<body>
  <div class="header">
    <h1>SEU Exam Routine</h1>
    <p>Southeast University · Department of Computer Science & Engineering</p>
    <div class="badge">${label}</div>
  </div>
  <div class="body">
    <div class="meta">
      <div class="meta-item">
        <div class="label">Semester</div>
        <div class="value">${semester}</div>
      </div>
      <div class="meta-item">
        <div class="label">Exams Found</div>
        <div class="value">${rows.length} course${rows.length !== 1 ? "s" : ""}</div>
      </div>
      <div class="meta-item">
        <div class="label">Generated</div>
        <div class="value">${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Time</th>
          <th>Course Code</th>
          <th>Course Name</th>
        </tr>
      </thead>
      <tbody>${tableRows}</tbody>
    </table>
    <div class="warning">
      <div class="warning-icon">⚠️</div>
      <p><strong>Important:</strong> This routine is generated from SEU Rate My Faculty and may not reflect the latest changes. Always verify your exam schedule through official SEU channels (email or notice board). Exams may be rescheduled or updated without prior notice on this platform.</p>
    </div>
    <div class="footer">
      <p>seu-ratemyfaculty.onrender.com · Generated ${new Date().toLocaleString()}</p>
      <div class="brand">SEU Rate My Faculty</div>
    </div>
  </div>
</body>
</html>`;

    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  };

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "hsl(var(--background))" }}>
      <Navbar />

      <main className="flex-1 container mx-auto px-4 py-10" style={{ maxWidth: "900px" }}>

        {/* Header */}
        <div className="flex items-center gap-4 mb-2">
          <div style={{
            width: "48px", height: "48px", display: "flex", alignItems: "center", justifyContent: "center",
            background: "hsl(var(--primary) / 0.1)", border: "1px solid hsl(var(--primary) / 0.3)",
            borderRadius: "14px", flexShrink: 0,
          }}>
            <CalendarDays style={{ width: "22px", height: "22px", color: "hsl(var(--primary))" }} />
          </div>
          <div>
            <h1 style={{
              fontFamily: "var(--font-display)", fontSize: "1.6rem", fontWeight: 800,
              color: "hsl(var(--foreground))", lineHeight: 1.2,
            }}>
              Exam Routine{" "}
              <span style={{
                background: "linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent)))",
                WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text",
              }}>Finder</span>
            </h1>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.85rem", color: "hsl(var(--muted-foreground))", marginTop: "2px" }}>
              Enter your course codes to find your personal exam schedule
            </p>
          </div>
        </div>

        {/* Loading */}
        {settingsLoading && (
          <div style={{ padding: "40px", textAlign: "center", fontFamily: "var(--font-sans)", fontSize: "0.88rem", color: "hsl(var(--muted-foreground))" }}>
            Loading...
          </div>
        )}

        {/* Routine label badge */}
        {settings?.routineLabel && (
          <div style={{
            display: "inline-flex", alignItems: "center", gap: "6px",
            marginBottom: "16px", marginTop: "8px",
            padding: "5px 12px", borderRadius: "999px",
            background: "hsl(var(--primary) / 0.08)", border: "1px solid hsl(var(--primary) / 0.2)",
            fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "hsl(var(--primary))", fontWeight: 600,
          }}>
            <Clock style={{ width: "12px", height: "12px" }} />
            {settings.routineLabel} · Updated {new Date(settings.updatedAt).toLocaleDateString()}
          </div>
        )}

        {/* Disclaimer */}
        {settings?.routineUrl && (
          <div style={{
            display: "flex", alignItems: "flex-start", gap: "10px",
            marginBottom: "20px", padding: "12px 16px", borderRadius: "12px",
            background: "hsl(45 90% 55% / 0.08)", border: "1px solid hsl(45 90% 55% / 0.3)",
          }}>
            <AlertTriangle style={{ width: "16px", height: "16px", color: "hsl(45 90% 45%)", flexShrink: 0, marginTop: "1px" }} />
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.78rem", color: "hsl(var(--foreground))", lineHeight: 1.6, margin: 0 }}>
              <strong>Always verify with official SEU emails or notice board.</strong> This routine may not reflect last-minute reschedules or updates.
            </p>
          </div>
        )}

        {/* No routine uploaded yet */}
        {!settingsLoading && !settings?.routineUrl && (
          <div style={{
            padding: "40px", textAlign: "center", borderRadius: "16px",
            background: "hsl(var(--card))", border: "1px solid hsl(var(--border))",
            fontFamily: "var(--font-sans)", color: "hsl(var(--muted-foreground))", fontSize: "0.9rem",
          }}>
            No exam routine has been uploaded yet. Check back when the university announces the schedule.
          </div>
        )}

        {/* Input section */}
        {settings?.routineUrl && (
          <>
            <div style={{
              background: "hsl(var(--card))", border: "1px solid hsl(var(--border))",
              borderRadius: "16px", padding: "20px", marginBottom: "16px",
            }}>
              <label style={{ fontFamily: "var(--font-sans)", fontSize: "0.78rem", fontWeight: 600, color: "hsl(var(--muted-foreground))", display: "block", marginBottom: "8px" }}>
                Type your course codes and press Enter or Space
              </label>

              {chips.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                  {chips.map(chip => (
                    <span key={chip} style={{
                      display: "inline-flex", alignItems: "center", gap: "5px",
                      padding: "4px 10px", borderRadius: "999px",
                      background: "hsl(var(--primary) / 0.12)", border: "1px solid hsl(var(--primary) / 0.3)",
                      fontFamily: "var(--font-sans)", fontSize: "0.78rem", fontWeight: 600, color: "hsl(var(--primary))",
                    }}>
                      {chip}
                      <button onClick={() => removeChip(chip)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex", color: "hsl(var(--primary))" }}>
                        <X style={{ width: "12px", height: "12px" }} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", gap: "10px" }}>
                <input
                  type="text"
                  placeholder="e.g. CSE365.1, MAT241.2, ECO461.6"
                  value={input}
                  onChange={e => setInput(e.target.value.toUpperCase())}
                  onKeyDown={handleInputKeyDown}
                  style={{
                    flex: 1, padding: "11px 14px", borderRadius: "10px",
                    background: "hsl(var(--secondary))", border: "1px solid hsl(var(--border))",
                    color: "hsl(var(--foreground))", fontFamily: "var(--font-sans)", fontSize: "0.88rem",
                    outline: "none",
                  }}
                />
                <button
                  onClick={handleFind}
                  disabled={chips.length === 0}
                  style={{
                    display: "flex", alignItems: "center", gap: "7px",
                    padding: "11px 20px", borderRadius: "10px",
                    background: chips.length === 0 ? "hsl(var(--secondary))" : "hsl(var(--primary))",
                    border: "none", cursor: chips.length === 0 ? "not-allowed" : "pointer",
                    color: chips.length === 0 ? "hsl(var(--muted-foreground))" : "white",
                    fontFamily: "var(--font-sans)", fontSize: "0.85rem", fontWeight: 600,
                    transition: "all 0.2s",
                  }}
                >
                  <Search style={{ width: "15px", height: "15px" }} />
                  {dataLoading ? "Loading..." : "Find"}
                </button>
              </div>
            </div>

            {/* Results */}
            {searched && chips.length > 0 && !dataLoading && (
              <>
                {/* Not found chips */}
                {notFoundChips.length > 0 && (
                  <div style={{
                    display: "flex", alignItems: "flex-start", gap: "10px",
                    marginBottom: "12px", padding: "12px 16px", borderRadius: "12px",
                    background: "hsl(0 70% 60% / 0.08)", border: "1px solid hsl(0 70% 60% / 0.25)",
                  }}>
                    <X style={{ width: "15px", height: "15px", color: "hsl(0 70% 55%)", flexShrink: 0, marginTop: "2px" }} />
                    <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.78rem", color: "hsl(var(--foreground))", margin: 0, lineHeight: 1.6 }}>
                      <strong>Not found in this routine:</strong>{" "}
                      {notFoundChips.map((chip, i) => (
                        <span key={chip}>
                          <span style={{
                            display: "inline-block", padding: "1px 8px", borderRadius: "999px",
                            background: "hsl(0 70% 60% / 0.12)", border: "1px solid hsl(0 70% 60% / 0.3)",
                            fontSize: "0.75rem", fontWeight: 600, color: "hsl(0 70% 50%)",
                            marginLeft: i > 0 ? "4px" : "0",
                          }}>{chip}</span>
                        </span>
                      ))}
                      <span style={{ color: "hsl(var(--muted-foreground))", marginLeft: "6px" }}>— double-check your course code or section number.</span>
                    </p>
                  </div>
                )}

                <div style={{
                  background: "hsl(var(--card))", border: "1px solid hsl(var(--border))",
                  borderRadius: "16px", overflow: "hidden",
                }}>
                  <div style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "16px 20px", borderBottom: "1px solid hsl(var(--border))",
                  }}>
                    <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.85rem", fontWeight: 700, color: "hsl(var(--foreground))" }}>
                      {filteredRows.length} exam{filteredRows.length !== 1 ? "s" : ""} found
                    </span>
                    {filteredRows.length > 0 && (
                      <button
                        onClick={handleDownloadPDF}
                        style={{
                          display: "flex", alignItems: "center", gap: "6px",
                          padding: "7px 14px", borderRadius: "8px",
                          background: "hsl(var(--primary) / 0.1)", border: "1px solid hsl(var(--primary) / 0.3)",
                          color: "hsl(var(--primary))", fontFamily: "var(--font-sans)", fontSize: "0.78rem", fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        <Download style={{ width: "13px", height: "13px" }} />
                        Download PDF
                      </button>
                    )}
                  </div>

                  {filteredRows.length === 0 ? (
                    <div style={{ padding: "40px", textAlign: "center", fontFamily: "var(--font-sans)", fontSize: "0.88rem", color: "hsl(var(--muted-foreground))" }}>
                      None of your courses were found in this routine. Double-check your course codes.
                    </div>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse" }}>
                        <thead>
                          <tr style={{ borderBottom: "1px solid hsl(var(--border))" }}>
                            {["Date", "Time", "Course Code", "Course Name"].map(h => (
                              <th key={h} style={{
                                padding: "11px 16px", textAlign: "left",
                                fontFamily: "var(--font-sans)", fontSize: "0.7rem", fontWeight: 700,
                                textTransform: "uppercase", letterSpacing: "0.06em",
                                color: "hsl(var(--muted-foreground))",
                              }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRows.map((row, i) => (
                            <tr key={i} style={{
                              borderBottom: "1px solid hsl(var(--border))",
                              transition: "background 0.15s",
                            }}
                              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = "hsl(var(--primary) / 0.04)"}
                              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = "transparent"}
                            >
                              {["date", "time", "course code", "course name"].map(key => (
                                <td key={key} style={{
                                  padding: "11px 16px",
                                  fontFamily: "var(--font-sans)", fontSize: "0.83rem",
                                  color: key === "course code" ? "hsl(var(--primary))" : "hsl(var(--foreground))",
                                  fontWeight: key === "course code" ? 700 : 400,
                                }}>
                                  {row[key] || row[key.replace(" ", "")] || "—"}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
