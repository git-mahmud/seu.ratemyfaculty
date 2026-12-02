import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CalendarDays, Search, Download, X, Clock } from "lucide-react";

export default function ExamRoutine() {
  const [input, setInput] = useState("");
  const [chips, setChips] = useState<string[]>([]);
  const [searched, setSearched] = useState(false);

  // Fetch settings separately
  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ["/api/routine/settings"],
    queryFn: async () => {
      const res = await fetch("/api/routine/settings");
      if (!res.ok) throw new Error("Failed to fetch settings");
      return res.json();
    },
  });

  // Only fetch data when user clicks Find
  const { data: routineData, isLoading: dataLoading, refetch } = useQuery({
    queryKey: ["/api/routine/data"],
    queryFn: async () => {
      const res = await fetch("/api/routine/data");
      if (!res.ok) throw new Error("Failed to fetch routine data");
      return res.json();
    },
    enabled: false, // don't auto-fetch on page load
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
    return chips.some(chip => courseCode.includes(chip));
  });

  const handleDownloadPDF = () => {
    const rows = filteredRows;
    const label = settings?.routineLabel || "Exam Routine";
    const keys = ["date", "day", "time", "course code", "course name", "room"];
    const headers = ["Date", "Day", "Time", "Course Code", "Course Name", "Room"];

    const tableRows = rows.map(row =>
      keys.map(k => row[k] || row[k.replace(" ", "")] || "").map(v => `<td style="padding:7px 10px;border:1px solid #ddd;font-size:12px">${v}</td>`).join("")
    ).map(r => `<tr>${r}</tr>`).join("");

    const html = `
      <html><head><title>${label}</title>
      <style>body{font-family:Arial,sans-serif;padding:24px}h2{margin-bottom:4px}p{color:#666;font-size:13px;margin-bottom:16px}table{border-collapse:collapse;width:100%}th{background:#6366f1;color:white;padding:8px 10px;font-size:12px;border:1px solid #6366f1}tr:nth-child(even){background:#f9f9f9}</style>
      </head><body>
      <h2>SEU Exam Routine</h2>
      <p>${label} · Generated ${new Date().toLocaleDateString()}</p>
      <table><thead><tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr></thead>
      <tbody>${tableRows}</tbody></table>
      </body></html>`;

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
            marginBottom: "24px", marginTop: "8px",
            padding: "5px 12px", borderRadius: "999px",
            background: "hsl(var(--primary) / 0.08)", border: "1px solid hsl(var(--primary) / 0.2)",
            fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "hsl(var(--primary))", fontWeight: 600,
          }}>
            <Clock style={{ width: "12px", height: "12px" }} />
            {settings.routineLabel} · Updated {new Date(settings.updatedAt).toLocaleDateString()}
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

              {/* Chips */}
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
                  placeholder="e.g. CSE101, MAT141, PHY151"
                  value={input}
                  onChange={e => setInput(e.target.value)}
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
                          {["Date", "Day", "Time", "Course Code", "Course Name", "Room"].map(h => (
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
                            {["date", "day", "time", "course code", "course name", "room"].map(key => (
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
            )}
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
