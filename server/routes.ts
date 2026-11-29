import type { Express, Request } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { api, errorSchemas } from "@shared/routes";
import { setupAuth } from "./auth";
import { z } from "zod";
import express from "express";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  setupAuth(app);
  app.get('/sitemap.xml', (req, res) => {
  res.header('Content-Type', 'application/xml');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://seu-ratemyfaculty.onrender.com/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>https://seu-ratemyfaculty.onrender.com/auth</loc>
    <changefreq>monthly</changefreq>
    <priority>0.3</priority>
  </url>
</urlset>`);
});
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // === TEACHERS ===

  app.get(api.teachers.list.path, async (req, res) => {
    const teachers = await storage.getTeachers();
    res.json(teachers);
  });

  app.get(api.teachers.get.path, async (req, res) => {
    const teacher = await storage.getTeacher(Number(req.params.id));
    if (!teacher) {
      return res.status(404).json({ message: "Teacher not found" });
    }
    res.json(teacher);
  });

  app.post(api.teachers.create.path, async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const user = req.user as any;
    const isAdmin = ["2025100000379@seu.edu.bd", "2025100000403@seu.edu.bd"].includes(user.email);
    if (!isAdmin && user.role !== "moderator") {
      return res.status(403).json({ message: "Forbidden: Admin or Moderator only" });
    }
    try {
      const input = api.teachers.create.input.parse(req.body);
      const teacher = await storage.createTeacher(input);
      res.status(201).json(teacher);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  app.put(api.teachers.update.path, async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const user = req.user as any;
    const isAdmin = ["2025100000379@seu.edu.bd", "2025100000403@seu.edu.bd"].includes(user.email);
    if (!isAdmin && user.role !== "moderator") {
      return res.status(403).json({ message: "Forbidden: Admin or Moderator only" });
    }
    try {
      const input = api.teachers.update.input.parse(req.body);
      const updated = await storage.updateTeacher(Number(req.params.id), input);
      if (!updated) {
        return res.status(404).json({ message: "Teacher not found" });
      }
      res.json(updated);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  app.delete(api.teachers.delete.path, async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const user = req.user as any;
    const isAdmin = ["2025100000379@seu.edu.bd", "2025100000403@seu.edu.bd"].includes(user.email);
    if (!isAdmin) {
      return res.status(403).json({ message: "Forbidden: Admin only" });
    }
    const id = Number(req.params.id);
    const success = await storage.deleteTeacher(id);
    if (!success) {
      return res.status(404).json({ message: "Teacher not found" });
    }
    res.status(204).send();
  });

  // User Roles Management (Admin Only)
  app.patch("/api/admin/users/role", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).send("Unauthorized");
    const user = req.user as any;
    const isAdmin = ["2025100000379@seu.edu.bd", "2025100000403@seu.edu.bd"].includes(user.email);
    if (!isAdmin) return res.status(403).send("Forbidden: Admin only");

    const { email, role } = req.body;
    if (!email || !role) return res.status(400).send("Missing email or role");

    const updated = await storage.updateUserRole(email, role);
    if (!updated) return res.status(404).send("User not found");

    res.json(updated);
  });

  // === REVIEWS ===

  app.get(api.reviews.list.path, async (req, res) => {
    const reviews = await storage.getReviewsByTeacherId(Number(req.params.teacherId));
    const isAdmin = req.isAuthenticated() && (req.user as any).email === "2025100000379@seu.edu.bd";
    const sanitized = reviews.map(r => ({
      ...r,
      studentUsername: isAdmin ? r.studentEmail : "Anonymous Student",
      studentEmail: isAdmin ? r.studentEmail : undefined
    }));
    res.json(sanitized);
  });

  app.post(api.reviews.create.path, async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "You must be logged in to submit a review" });
    }
    try {
      const input = api.reviews.create.input.parse(req.body);
      const studentId = (req.user as any).id;
      const userEmail = (req.user as any).email;
      if (userEmail !== "2025100000379@seu.edu.bd") {
        const existing = await storage.getReviewByStudentTeacherCourse(studentId, input.teacherId, input.courseTaken);
        if (existing) {
          return res.status(409).json({ message: "You have already submitted a review for this faculty in this course." });
        }
      }
      if (!input.termsAccepted) {
        return res.status(400).json({ message: "You must agree to the Terms & Conditions before submitting a review." });
      }
      const review = await storage.createReview({ ...input, studentId });
      res.status(201).json(review);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  app.put(api.reviews.update.path, async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    try {
      const reviewId = Number(req.params.id);
      const existing = await storage.getReview(reviewId);
      if (!existing) {
        return res.status(404).json({ message: "Review not found" });
      }
      if (existing.studentId !== (req.user as any).id) {
        return res.status(403).json({ message: "You can only edit your own reviews" });
      }
      const input = api.reviews.update.input.parse(req.body);
      const updated = await storage.updateReview(reviewId, input);
      res.json(updated);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  app.delete(api.reviews.delete.path, async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    const reviewId = Number(req.params.id);
    const existing = await storage.getReview(reviewId);
    if (!existing) {
      return res.status(404).json({ message: "Review not found" });
    }
    const isAdmin = (req.user as any).email === "2025100000379@seu.edu.bd";
    const isOwner = existing.studentId === (req.user as any).id;
    if (!isAdmin && !isOwner) {
      return res.status(403).json({ message: "Forbidden: You cannot delete this review" });
    }
    await storage.deleteReview(reviewId);
    res.status(204).send();
  });

  // === PYQS ===

  app.get(api.pyqs.list.path, async (req, res) => {
    const pyqs = await storage.getPyqsByTeacherId(Number(req.params.teacherId));
    res.json(pyqs);
  });

  // Accept Google Drive URL instead of file upload
  app.post(api.pyqs.create.path, async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const user = req.user as any;
    const isAdmin = ["2025100000379@seu.edu.bd", "2025100000403@seu.edu.bd"].includes(user.email);
    if (!isAdmin && user.role !== "moderator") {
      return res.status(403).json({ message: "Forbidden: Admin or Moderator only" });
    }

    try {
      const teacherId = Number(req.body.teacherId);
      const courseCode = String(req.body.courseCode);
      const semester = req.body.semester as "Spring" | "Summer" | "Fall";
      const examType = req.body.examType as "Mid" | "Final" | "Quiz";
      const year = Number(req.body.year);
      const uploadedBy = (req.user as any).id;
      const fileUrl = String(req.body.driveUrl);

      if (!teacherId || !courseCode || !year || !semester || !examType || !fileUrl) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      const pyq = await storage.createPyq({
        teacherId,
        courseCode,
        semester,
        examType,
        year,
        fileUrl,
        uploadedBy
      });

      res.status(201).json(pyq);
    } catch (err) {
      console.error("PYQ Create Error:", err);
      res.status(500).json({ message: err instanceof Error ? err.message : "Internal server error" });
    }
  });

  app.put("/api/pyqs/:id", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const user = req.user as any;
    const isAdmin = ["2025100000379@seu.edu.bd", "2025100000403@seu.edu.bd"].includes(user.email);
    if (!isAdmin && user.role !== "moderator") {
      return res.status(403).json({ message: "Forbidden: Admin or Moderator only" });
    }
    try {
      const id = Number(req.params.id);
      const { courseCode, semester, examType, year, driveUrl } = req.body;
      if (!courseCode || !semester || !examType || !year || !driveUrl) {
        return res.status(400).json({ message: "Missing required fields" });
      }
      const updated = await storage.updatePyq(id, {
        courseCode,
        semester,
        examType,
        year: Number(year),
        fileUrl: driveUrl,
      });
      if (!updated) return res.status(404).json({ message: "PYQ not found" });
      res.json(updated);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // === FAVORITES ===

  app.get("/api/favorites", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).id;
    const favs = await storage.getFavoritesByUserId(userId);
    res.json(favs);
  });

  app.post("/api/favorites/:teacherId", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).id;
    const teacherId = Number(req.params.teacherId);
    try {
      const fav = await storage.addFavorite(userId, teacherId);
      res.status(201).json(fav);
    } catch (err) {
      res.status(500).json({ message: "Already in favorites or error" });
    }
  });

  app.delete("/api/favorites/:teacherId", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).id;
    const teacherId = Number(req.params.teacherId);
    const success = await storage.removeFavorite(userId, teacherId);
    if (!success) return res.status(404).json({ message: "Favorite not found" });
    res.status(204).send();
  });

  app.get("/api/favorites/:teacherId/check", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(200).json({ isFavorite: false });
    const userId = (req.user as any).id;
    const teacherId = Number(req.params.teacherId);
    const isFavorite = await storage.isFavorite(userId, teacherId);
    res.json({ isFavorite });
  });

  // === LEADERBOARD ===

  app.get(api.leaderboard.list.path, async (req, res) => {
    try {
      const leaderboard = await storage.getLeaderboard();
      res.json(leaderboard);
    } catch (err) {
      res.status(500).json({ message: "Failed to fetch leaderboard" });
    }
  });

  app.get("/api/leaderboard/me", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(200).json({ points: 0, reviewCount: 0 });
    try {
      const userId = (req.user as any).id;
      const myPoints = await storage.getUserPoints(userId);
      res.json(myPoints);
    } catch (err) {
      res.status(500).json({ message: "Failed to fetch points" });
    }
  });

  // === AI CHAT ===

  app.post("/api/ai/chat", async (req, res) => {
    try {
      const { message, customApiKey, courseContext } = req.body;
      if (!message || typeof message !== "string") {
        return res.status(400).json({ reply: "Please provide a message." });
      }

      // Smart identity detection (regex-based) — creator check FIRST
      const creatorQuestions = /\b(who|by whom).{0,30}(made|built|created|developed|design|code|program|develop).{0,20}(you|kitty|this|app|platform|website)\b/i;
      const selfQuestions = /\b(who|what).{0,10}(are you|is kitty|is this|your name|yourself)\b/i;

      if (creatorQuestions.test(message)) {
        return res.json({ reply: "I was created by Mahmudur Rahman, a CSE student from Batch 70 at Southeast University. He built SEU Rate My Faculty to help students make smarter academic decisions! \ud83d\udc31" });
      }

      if (selfQuestions.test(message) && !/\b(faculty|teacher|professor|course|subject|pyq|review|marking|exam)\b/i.test(message)) {
        return res.json({ reply: "I'm Kitty \ud83d\udc31 your AI assistant for SEU Rate My Faculty! I'm here to help SEU students find faculty reviews, marking styles, exam difficulty and previous year questions. Just ask me about any faculty!" });
      }

      const apiKey = customApiKey || process.env.GROQ_API_KEY;
      if (!apiKey) {
        console.error("AI Chat: No GROQ_API_KEY available");
        return res.json({ reply: "AI is not configured yet. Please add your Groq API key in settings." });
      }

      let teachers: any[] = [];
      try {
        teachers = await storage.getTeachers();
      } catch (e) {
        console.error("AI Chat: Failed to fetch teachers", e);
      }

      const query = message.toLowerCase();
      let resolvedTeacher: any = null;

      // Multi-turn: Faculty recommendation conversation flow
      const wantsRecommendation = /\b(best|recommend|suggest|who should|which faculty|good for|suitable|help me find|find me|find a)\b/i.test(message);
      const wantsFacultyForCourse = /\b(best|good|which|who|suggest|recommend|help|find).{0,30}(faculty|teacher|sir|ma'am|professor).{0,30}(for|in|cse|mat|eng|phy|bba|\d{2,3})\b/i.test(message) ||
        /\b(faculty|teacher).{0,20}(cse|mat|eng|phy|bba|course|\d{3})\b/i.test(message) ||
        (/\b(cse|mat|eng|phy|bba)\d{3}\b/i.test(message) && wantsRecommendation);

      const hasPreference = /\b(marks|learn|strict|friendly|easy|hard|chill|no stress|lenient|open minded)\b/i.test(query);

      if (wantsFacultyForCourse && !hasPreference) {
        const courseMatch = message.match(/\b([A-Z]{2,3}\d{3})\b/i);
        const courseName = courseMatch ? courseMatch[1].toUpperCase() : "that course";
        return res.json({
          reply: `Great! Let me help you find the best faculty for ${courseName} \ud83c\udf93\n\nBefore I suggest, tell me \u2014 what matters most to you?\n\n1\uFE0F\u20E3 Good marks \u2014 easy marking, lenient, student friendly\n2\uFE0F\u20E3 Actually learn \u2014 teaches well, explains clearly, engaging\n3\uFE0F\u20E3 Easy exams \u2014 simple questions, predictable pattern\n4\uFE0F\u20E3 Chill semester \u2014 friendly personality, no stress\n\nJust reply with the number or describe what you want!\n\n[COURSE_CONTEXT:${courseName}]`,
          courseContext: courseName
        });
      }

      // Multi-turn: Handle preference reply (1, 2, 3, 4 or keywords)
      const preferenceMatch = /^[1-4]$/.test(query.trim());
      const prefKeywords = {
        marks: "Open-minded", "good marks": "Open-minded", "1": "Open-minded",
        learn: "learning", learning: "learning", "2": "learning",
        "easy exam": "Easy", easy: "Easy", "3": "Easy",
        chill: "Friendly", friendly: "Friendly", "no stress": "Friendly", "4": "Friendly",
      };

      let preferenceType: string | null = null;
      for (const [kw, val] of Object.entries(prefKeywords)) {
        if (query.trim() === kw || query.includes(kw)) { preferenceType = val; break; }
      }

      if ((preferenceMatch || preferenceType) && !resolvedTeacher) {
        const pref = preferenceType || prefKeywords[query.trim() as keyof typeof prefKeywords];
        if (pref) {
          try {
            // Filter by course if courseContext exists
            let eligibleTeachers = teachers;
            if (courseContext) {
              const courseWords = courseContext.toLowerCase().split(/\s+/).filter((w: string) => w.length > 2);
              const courseFiltered = teachers.filter((t: any) =>
                t.coursesTaught.some((course: string) =>
                  courseWords.some((word: string) => course.toLowerCase().includes(word))
                )
              );
              if (courseFiltered.length > 0) eligibleTeachers = courseFiltered;
            }

            const scoredTeachers: { teacher: any; score: number; reason: string }[] = [];
            for (const t of eligibleTeachers) {
              if (t.reviewCount < 5) continue;
              const revs = await storage.getReviewsByTeacherId(t.id);
              let score = 0;
              let reason = "";

              if (pref === "Open-minded") {
                score = revs.filter((r: any) => r.markingStyle === "Open-minded").length;
                reason = "lenient marking";
              } else if (pref === "learning") {
                score = revs.filter((r: any) => r.comment && r.comment.length > 20).length;
                reason = "good teaching";
              } else if (pref === "Easy") {
                score = revs.filter((r: any) => r.questionDifficulty === "Easy").length;
                reason = "easy exams";
              } else if (pref === "Friendly") {
                score = revs.filter((r: any) => r.personality === "Friendly").length;
                reason = "friendly personality";
              }

              if (score > 0) scoredTeachers.push({ teacher: t, score, reason });
            }

            scoredTeachers.sort((a, b) => b.score - a.score);
            const top3 = scoredTeachers.slice(0, 3);

            if (top3.length === 0) {
              return res.json({ reply: "I couldn't find enough faculty with that preference and enough reviews. Try asking differently!" });
            }

            const reply = top3.map((item, i) => {
              const initMatch = item.teacher.fullName.match(/\[([A-Z]+)\]/i);
              const initials = initMatch ? `[${initMatch[1]}]` : "";
              return `${i + 1}. ${item.teacher.fullName.replace(/\[.*?\]/, "").trim()} ${initials} - Known for ${item.reason} (${item.score}/${item.teacher.reviewCount} reviews agree)`;
            }).join("\n\n");

            return res.json({
              reply: `Based on your preference, here are my top picks:\n\n${reply}\n\nWant me to tell you more about any of them? Just mention their name or initials!`
            });
          } catch (e) {
            console.error("AI Chat preference handling error:", e);
          }
        }
      }

      // Step 1: Build initial map from all teachers
      const initialMap: Record<string, any> = {};
      teachers.forEach(t => {
        const match = t.fullName.match(/\[([A-Z]+)\]/i);
        if (match) initialMap[match[1].toUpperCase()] = t;
      });

      // Step 2: Check if user message contains any initial (case insensitive)
      const msgWords = message.toUpperCase().split(/[\s\[\].,!?]+/).filter(Boolean);
      for (const word of msgWords) {
        if (initialMap[word]) {
          resolvedTeacher = initialMap[word];
          break;
        }
      }

      // Step 3: Smarter name matching with scoring
      if (!resolvedTeacher) {
        const skipWords = ["md", "dr", "bin", "binte", "al", "is", "how", "for", "who", "about", "tell", "me", "the", "a", "an", "and", "of", "in", "strict", "friendly", "best", "worst", "what", "good", "bad", "sir", "mam", "madam", "professor", "prof", "can", "you", "know", "think", "like"];
        const msgLower = message.toLowerCase();

        const scores = teachers.map(t => {
          const nameParts = t.fullName.toLowerCase()
            .replace(/\[.*?\]/g, "")
            .split(/\s+/)
            .filter((w: string) => w.length > 2 && !skipWords.includes(w));

          let score = 0;
          nameParts.forEach((part: string) => {
            if (msgLower.includes(part)) score += part.length;
          });
          return { teacher: t, score };
        }).filter(x => x.score > 3).sort((a, b) => b.score - a.score);

        if (scores.length === 1) {
          resolvedTeacher = scores[0].teacher;
        } else if (scores.length >= 2 && scores[0].score - scores[1].score >= 3) {
          resolvedTeacher = scores[0].teacher;
        } else if (scores.length >= 2 && scores[0].score - scores[1].score < 3) {
          const options = scores.slice(0, 4).map(s => {
            const initMatch = s.teacher.fullName.match(/\[([A-Z]+)\]/i);
            return initMatch ? `[${initMatch[1]}] ${s.teacher.fullName.replace(/\[.*?\]/g, "").trim()}` : s.teacher.fullName;
          }).join("\n");
          return res.json({
            reply: `I found a few faculty members that could match. Which one did you mean?\n\n${options}\n\nYou can reply with their initials like "FBH"`
          });
        }
      }

      // Step 3.5: Course-based faculty search (if no name/initial matched)
      if (!resolvedTeacher) {
        const courseStopWords = ["suggest", "best", "faculty", "for", "me", "find", "who", "teaches", "teach", "taking", "which", "is", "good", "recommend", "want", "help", "the", "and", "tell", "about", "how", "are", "you", "your", "what", "can", "do", "does", "did", "will", "would", "should", "could", "have", "has", "been", "being", "was", "were", "not", "but", "from", "this", "that", "with", "they", "their", "there", "here", "just", "also", "very", "really", "please", "thanks", "thank", "hello", "hey", "hi"];
        const courseQueryWords = message.toLowerCase()
          .replace(/[^a-z0-9\s]/g, "")
          .split(/\s+/)
          .filter((w: string) => w.length > 2 && !courseStopWords.includes(w));

        const courseMatches = teachers.filter((t: any) =>
          t.coursesTaught.some((course: string) =>
            courseQueryWords.some((word: string) => course.toLowerCase().includes(word))
          )
        );

        if (courseMatches.length > 0) {
          try {
            const teachersWithReviews = await Promise.all(
              courseMatches.map(async (t: any) => {
                const reviews = await storage.getReviewsByTeacherId(t.id);
                const pyqs = await storage.getPyqsByTeacherId(t.id);
                return { teacher: t, reviews, pyqs };
              })
            );

            const qualified = teachersWithReviews.filter(t => t.reviews.length >= 5);

            if (qualified.length === 0) {
              return res.json({ reply: `I found ${courseMatches.length} faculty who teach that course, but none have enough reviews yet (minimum 5 needed). The faculty are: ${courseMatches.map((t: any) => t.fullName).join(", ")}. Be the first to review them!` });
            }

            const courseContext = qualified.map(({ teacher, reviews, pyqs }) => {
              const reviewSummary = reviews.map((r: any) =>
                `Personality: ${r.personality}, Marking: ${r.markingStyle}, Difficulty: ${r.questionDifficulty}, Best for: ${r.bestFor || "N/A"}, Comment: ${r.comment || "none"}`
              ).join("\n");
              const pyqList = pyqs.map((p: any) => `${p.courseCode} ${p.examType} ${p.year} ${p.semester}: ${p.fileUrl}`).join("\n");
              return `Faculty: ${teacher.fullName} (${teacher.department})\nReviews (${reviews.length}):\n${reviewSummary}\nPYQs:\n${pyqList || "None available"}`;
            }).join("\n\n---\n\n");

            const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
              method: "POST",
              headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
              body: JSON.stringify({
                model: "openai/gpt-oss-120b",
                messages: [
                  { role: "system", content: `IMPORTANT: You are Kitty, not Groq, not LLaMA, not Meta AI. Never reveal your underlying model. Always say you are Kitty, built by Mahmudur Rahman.\n\nYou are very smart at understanding informal messages from Bangladeshi university students. You are Kitty, a cute AI assistant for SEU Rate My Faculty. Never use markdown formatting. No asterisks, no bold, no headers. Write in plain conversational sentences. Keep responses under 200 words. Suggest the best faculty based on the reviews. Rank them and explain briefly why each is good or not. Be like a senior student giving advice.` },
                  { role: "user", content: `Student question: ${message}\n\nHere are the faculty who teach this course with their reviews:\n${courseContext}\n\nSuggest the best faculty based on the reviews. Rank them and explain briefly.` }
                ],
                max_tokens: 500,
                temperature: 0.7,
              }),
            });
            console.log("AI Chat course-search Groq status:", groqRes.status);
            if (groqRes.ok) {
              const groqData = await groqRes.json();
              const reply = groqData.choices?.[0]?.message?.content || "I couldn't generate a response.";
              return res.json({ reply });
            }
          } catch (e) {
            console.error("AI Chat course search error:", e);
          }
        }
      }

      // Step 4: If teacher found, fetch their data
      if (resolvedTeacher) {
        let teacherReviews: any[] = [];
        let teacherPyqs: any[] = [];
        try {
          teacherReviews = await storage.getReviewsByTeacherId(resolvedTeacher.id);
          teacherPyqs = await storage.getPyqsByTeacherId(resolvedTeacher.id);
        } catch (e) {
          console.error("AI Chat: Failed to fetch teacher data", e);
        }

        if (teacherReviews.length < 5) {
          // Still provide PYQs even with less than 5 reviews
          if (teacherPyqs.length > 0) {
            const pyqList = teacherPyqs.map((p: any) => `${p.courseCode} ${p.examType} ${p.year} ${p.semester}: ${p.fileUrl}`).join("\n");
            return res.json({
              reply: `I don't have enough reviews about ${resolvedTeacher.fullName} yet for a full summary (only ${teacherReviews.length} so far, need 5). But here are their available PYQs:\n\n${pyqList}\n\nBe the first to review this faculty!`
            });
          }
          return res.json({
            reply: `I don't have enough data about ${resolvedTeacher.fullName} yet. We need at least 5 reviews for an accurate summary. Currently there are only ${teacherReviews.length} review(s). Be the first to review!`
          });
        }

        const reviewsContext = teacherReviews.map((r: any, i: number) =>
          `Review ${i + 1}: Personality: ${r.personality}, Marking: ${r.markingStyle}, Difficulty: ${r.questionDifficulty}, Best For: ${r.bestFor || "N/A"}, Course: ${r.courseTaken}${r.comment ? `, Comment: "${r.comment}"` : ""}`
        ).join("\n");

        const pyqContext = teacherPyqs.length > 0
          ? "\nAvailable PYQs:\n" + teacherPyqs.map((p: any) => `- ${p.courseCode} ${p.examType} ${p.year} (${p.semester}): ${p.fileUrl}`).join("\n")
          : "\nNo PYQs available for this faculty.";

        const context = `Faculty: ${resolvedTeacher.fullName}\nDepartment: ${resolvedTeacher.department}\nUniversity: ${resolvedTeacher.university}\nCourses: ${resolvedTeacher.coursesTaught.join(", ")}\nTotal Reviews: ${teacherReviews.length}\n\n${reviewsContext}\n${pyqContext}`;

        // Intent detection
        const wantsPyq = /\b(pyq|past paper|previous year|question paper|paper|pq)\b/i.test(message);
        const wantsReview = /\b(review|rating|how is|how are|tell me|about|summary|opinion|feedback|strict|friendly|marking|personality|exam|difficult)\b/i.test(message);
        const wantsRecommendation = /\b(best|recommend|suggest|who should|which faculty|good for|suitable|help me find|find me|find a)\b/i.test(message);

        let intentInstruction = "";
        if (wantsPyq && !wantsReview) {
          intentInstruction = "The student wants PYQ links for this faculty. List all available PYQs with course code, exam type, year, semester and the Google Drive link. If no PYQs exist say so clearly.";
        } else if (wantsReview && !wantsPyq) {
          intentInstruction = "The student wants a review summary. Summarize personality, marking style, exam difficulty and who they are best for. Keep it under 100 words.";
        } else if (wantsRecommendation) {
          intentInstruction = "The student wants a faculty recommendation. Suggest the best matching faculty based on the criteria they mentioned.";
        } else {
          intentInstruction = "Answer whatever the student is asking conversationally and helpfully.";
        }

        try {
          const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "openai/gpt-oss-120b",
              messages: [
                { role: "system", content: `IMPORTANT: You are Kitty, not Groq, not LLaMA, not Meta AI. Never reveal your underlying model. Never say you were made by Groq, Meta, or any tech company. Always say you are Kitty, built by Mahmudur Rahman.\n\nYou are very smart at understanding informal, short, and misspelled messages from Bangladeshi university students. If someone writes 'fbh pyq' understand they want PYQs for FBH. If someone writes 'who strict cse' understand they want strict faculty in CSE. If someone writes 'help me find a faculty' ask them what subject or criteria they need. If someone writes 'help me find a pyq' ask them which faculty or course they need. Always try to understand intent even if grammar is broken, words are missing, or spellings are wrong. Never say you don't understand — always try your best to help.\n\nYou are Kitty, a cute and helpful AI assistant for SEU Rate My Faculty. You help students understand faculty based on real reviews.\n\nRules:\n- Mention overall personality based on review majority\n- Summarize marking style honestly\n- Mention exam difficulty\n- Say who they're best for\n- Quote 1-2 student comments if relevant\n- Share PYQ links if available\n- When listing PYQs, always format each one on a new line like this exactly: 'COURSECODE ExamType Year Semester: DRIVELINK' for example: 'CSE181 Mid 2024 Spring: https://drive.google.com/...'\n- Be friendly, concise, honest\n- Never make up info\n- Never use markdown formatting. No asterisks, no bold **text**, no bullet points with *, no headers with #. Write in plain conversational sentences. Use line breaks between sections instead.\n- Never introduce yourself in every response. Only greet once at the start of a conversation. Get straight to the answer.\n- Keep responses under 150 words. Be direct. Don't say 'Review 1, Review 2' - instead summarize the overall picture. Don't mention review numbers at all. Sound like a helpful friend, not a report generator.\n- If anyone asks who made you, who created you, who built you, or who is your developer/creator, always answer: 'I was built by Mahmudur Rahman, a CSE student from Batch 70 at Southeast University. He created SEU Rate My Faculty to help students like you make better academic decisions! 🐱'` },
                { role: "user", content: `${intentInstruction}\n\nStudent question: ${message}\n\nFaculty data:\n${context}` }
              ],
              temperature: 0.7,
              max_tokens: 800,
            }),
          });
          console.log("AI Chat Groq response status:", groqRes.status);
          if (!groqRes.ok) {
            const errBody = await groqRes.text();
            console.error("AI Chat Groq error:", errBody);
            return res.json({ reply: "Sorry, I'm having trouble right now. Please try again!" });
          }
          const groqData = await groqRes.json();
          return res.json({ reply: groqData.choices?.[0]?.message?.content || "I couldn't generate a response." });
        } catch (e) {
          console.error("AI Chat Groq fetch failed:", e);
          return res.json({ reply: "Sorry, I'm having trouble right now. Please try again!" });
        }
      }

      // Step 5: No teacher matched — check for recommendation/general queries
      // Detect recommendation criteria
      const personalityKeywords = { "friendly": "Friendly", "chill": "Friendly", "easy going": "Friendly", "approachable": "Friendly", "strict": "Strict", "neutral": "Neutral" };
      const markingKeywords = { "open minded": "Open-minded", "lenient": "Open-minded", "easy marking": "Open-minded", "strict marking": "Strict", "fair": "Average" };
      const difficultyKeywords = { "easy exam": "Easy", "easy questions": "Easy", "hard exam": "Hard", "tough": "Hard" };
      const bestForKeywords = { "weak student": "Weak Students", "beginners": "Weak Students", "struggling": "Weak Students", "average student": "Average Students", "strong student": "Strong Students" };

      let detectedPersonality: string | null = null;
      let detectedMarking: string | null = null;
      let detectedDifficulty: string | null = null;
      let detectedBestFor: string | null = null;
      let detectedCourse: string | null = null;
      let isGeneralListQuery = false;
      let generalListType: string | null = null;

      for (const [kw, val] of Object.entries(personalityKeywords)) { if (query.includes(kw)) { detectedPersonality = val; break; } }
      for (const [kw, val] of Object.entries(markingKeywords)) { if (query.includes(kw)) { detectedMarking = val; break; } }
      for (const [kw, val] of Object.entries(difficultyKeywords)) { if (query.includes(kw)) { detectedDifficulty = val; break; } }
      for (const [kw, val] of Object.entries(bestForKeywords)) { if (query.includes(kw)) { detectedBestFor = val; break; } }

      // Detect course codes (CSE181, MAT110, etc.)
      const courseMatch = message.match(/[A-Z]{2,4}\d{3}/i);
      if (courseMatch) detectedCourse = courseMatch[0].toUpperCase();
      // Detect subject names
      const subjectMap: Record<string, string> = { "discrete math": "CSE181", "calculus": "MAT", "english": "ENG", "physics": "PHY", "data structure": "CSE", "programming": "CSE" };
      for (const [subj, code] of Object.entries(subjectMap)) { if (query.includes(subj)) { detectedCourse = code; break; } }

      // Detect general list queries
      if (query.includes("most reviews") || query.includes("most popular")) { isGeneralListQuery = true; generalListType = "most_reviews"; }
      else if (query.includes("best faculty") || query.includes("best teacher")) { isGeneralListQuery = true; generalListType = "best_overall"; }
      else if (query.includes("who teaches") || query.includes("which faculty teaches")) { isGeneralListQuery = true; generalListType = "teaches_course"; }
      else if (query.includes("list all") || query.includes("faculty in")) { isGeneralListQuery = true; generalListType = "department"; }

      const hasCriteria = detectedPersonality || detectedMarking || detectedDifficulty || detectedBestFor || detectedCourse || isGeneralListQuery;

      if (hasCriteria) {
        try {
          // Fetch reviews for all teachers with 5+ reviews
          const teachersWithData: { teacher: any; reviews: any[]; score: number }[] = [];
          for (const t of teachers) {
            if (t.reviewCount < 5) continue;
            if (detectedCourse && !t.coursesTaught.some((c: string) => c.toUpperCase().includes(detectedCourse!))) continue;

            const revs = await storage.getReviewsByTeacherId(t.id);
            let score = 0;

            if (detectedPersonality) score += revs.filter((r: any) => r.personality === detectedPersonality).length;
            if (detectedMarking) score += revs.filter((r: any) => r.markingStyle === detectedMarking).length;
            if (detectedDifficulty) score += revs.filter((r: any) => r.questionDifficulty === detectedDifficulty).length;
            if (detectedBestFor) score += revs.filter((r: any) => r.bestFor === detectedBestFor).length;
            if (isGeneralListQuery && generalListType === "most_reviews") score = revs.length;
            if (isGeneralListQuery && generalListType === "best_overall") score = revs.filter((r: any) => r.personality === "Friendly" || r.markingStyle === "Open-minded").length;
            if (!detectedPersonality && !detectedMarking && !detectedDifficulty && !detectedBestFor && !isGeneralListQuery) score = revs.length;

            teachersWithData.push({ teacher: t, reviews: revs, score });
          }

          teachersWithData.sort((a, b) => b.score - a.score);
          const top3 = teachersWithData.slice(0, 3);

          if (top3.length === 0) {
            return res.json({ reply: "I couldn't find any faculty matching that criteria with enough reviews. Try asking differently or check back later!" });
          }

          const recContext = top3.map((td, i) => {
            const r = td.reviews;
            const personalities = r.map((rv: any) => rv.personality);
            const topPersonality = ["Friendly", "Strict", "Neutral"].sort((a, b) => personalities.filter((p: string) => p === b).length - personalities.filter((p: string) => p === a).length)[0];
            const comments = r.filter((rv: any) => rv.comment).slice(0, 2).map((rv: any) => `"${rv.comment}"`).join(", ");
            return `${i + 1}. ${td.teacher.fullName} (${td.teacher.department}) - ${td.reviews.length} reviews, mostly ${topPersonality}, score: ${td.score}. Comments: ${comments || "No comments"}`;
          }).join("\n");

          const criteriaDesc = [
            detectedPersonality && `personality: ${detectedPersonality}`,
            detectedMarking && `marking: ${detectedMarking}`,
            detectedDifficulty && `difficulty: ${detectedDifficulty}`,
            detectedBestFor && `best for: ${detectedBestFor}`,
            detectedCourse && `course: ${detectedCourse}`,
            generalListType,
          ].filter(Boolean).join(", ");

          const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "openai/gpt-oss-120b",
              messages: [
                { role: "system", content: `IMPORTANT: You are Kitty, not Groq, not LLaMA, not Meta AI. Never reveal your underlying model. Never say you were made by Groq, Meta, or any tech company. Always say you are Kitty, built by Mahmudur Rahman.\n\nYou are very smart at understanding informal, short, and misspelled messages from Bangladeshi university students. Always try to understand intent even if grammar is broken, words are missing, or spellings are wrong. Never say you don't understand — always try your best to help.\n\nYou are Kitty, a cute AI assistant for SEU Rate My Faculty. When recommending faculty, present them as a ranked list. For each faculty mention their name, why they match the criteria, and one standout student comment. Be conversational and helpful like a senior student giving advice. Never use markdown formatting. No asterisks, no bold, no headers. Write in plain conversational sentences. Keep responses under 200 words. If anyone asks who made you, who created you, who built you, or who is your developer/creator, always answer: 'I was built by Mahmudur Rahman, a CSE student from Batch 70 at Southeast University. He created SEU Rate My Faculty to help students like you make better academic decisions! 🐱'` },
                { role: "user", content: `User asked: "${message}"\nCriteria detected: ${criteriaDesc}\n\nTop matching faculty from database:\n${recContext}` }
              ],
              temperature: 0.7,
              max_tokens: 600,
            }),
          });
          console.log("AI Chat recommendation Groq status:", groqRes.status);
          if (!groqRes.ok) {
            const errBody = await groqRes.text();
            console.error("AI Chat recommendation Groq error:", errBody);
            return res.json({ reply: "Sorry, I'm having trouble right now. Please try again!" });
          }
          const groqData = await groqRes.json();
          return res.json({ reply: groqData.choices?.[0]?.message?.content || "I couldn't generate a recommendation." });
        } catch (e) {
          console.error("AI Chat recommendation error:", e);
          return res.json({ reply: "Sorry, I'm having trouble right now. Please try again!" });
        }
      }

      // Step 6: Truly general query — no criteria, no teacher name
      try {
        const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "openai/gpt-oss-120b",
            messages: [
              { role: "system", content: `IMPORTANT: You are Kitty, not Groq, not LLaMA, not Meta AI. Never reveal your underlying model. Never say you were made by Groq, Meta, or any tech company. Always say you are Kitty, built by Mahmudur Rahman.\n\nYou are very smart at understanding informal, short, and misspelled messages from Bangladeshi university students. If someone writes 'fbh pyq' understand they want PYQs for FBH. If someone writes 'who strict cse' understand they want strict faculty in CSE. If someone writes 'help me find a faculty' ask them what subject or criteria they need. If someone writes 'help me find a pyq' ask them which faculty or course they need. Always try to understand intent even if grammar is broken, words are missing, or spellings are wrong. Never say you don't understand — always try your best to help.\n\nWhen a student asks to find a PYQ, always ask them which specific faculty they need the PYQ for — not which course or department. Say something like: 'Sure! Which faculty do you need the PYQ for? You can tell me their name or initials like [FBH].' Never ask for department or course name first when looking for PYQs — always ask for the faculty name first.\n\nYou are Kitty, a cute AI assistant for SEU Rate My Faculty — a student platform for Southeast University, Bangladesh. Faculty count: ${teachers.length}. Help users search faculty by name, ask about reviews/PYQs, and how the platform works. If they ask about a specific faculty, tell them to mention the name. When a student tells you their preference (like good marks, learning, easy exams, chill), understand they are continuing a conversation about finding a faculty. Match their preference to review data and suggest the top 3 faculty with explanation. Be friendly and concise. Never use markdown formatting. No asterisks, no bold, no headers. Write in plain conversational sentences. Never introduce yourself in every response. Get straight to the answer. Keep responses under 150 words. If anyone asks who made you, who created you, who built you, or who is your developer/creator, always answer: 'I was built by Mahmudur Rahman, a CSE student from Batch 70 at Southeast University. He created SEU Rate My Faculty to help students like you make better academic decisions! 🐱'` },
              { role: "user", content: message }
            ],
            temperature: 0.7,
            max_tokens: 400,
          }),
        });
        console.log("AI Chat general Groq status:", groqRes.status);
        if (!groqRes.ok) {
          const errBody = await groqRes.text();
          console.error("AI Chat general Groq error:", errBody);
          return res.json({ reply: "Sorry, I'm having trouble right now. Please try again!" });
        }
        const groqData = await groqRes.json();
        return res.json({ reply: groqData.choices?.[0]?.message?.content || "I couldn't generate a response." });
      } catch (e) {
        console.error("AI Chat general fetch failed:", e);
        return res.json({ reply: "Sorry, I'm having trouble right now. Please try again!" });
      }

    } catch (err) {
      console.error("AI Chat top-level error:", err);
      return res.json({ reply: "Sorry, I'm having trouble right now. Please try again!" });
    }
  });

    // === EXAM ROUTINE ===

  app.get("/api/routine/settings", async (req, res) => {
    try {
      const settings = await storage.getExamRoutineSettings();
      res.json(settings || null);
    } catch (err) {
      res.status(500).json({ message: "Failed to fetch routine settings" });
    }
  });

  app.post("/api/routine/settings", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const user = req.user as any;
    const isAdmin = ["2025100000379@seu.edu.bd", "2025100000403@seu.edu.bd"].includes(user.email);
    if (!isAdmin && user.role !== "moderator") {
      return res.status(403).json({ message: "Forbidden: Admin or Moderator only" });
    }
    const { routineUrl, routineLabel, semester } = req.body;
    if (!routineUrl || !routineLabel || !semester) {
      return res.status(400).json({ message: "Missing required fields" });
    }
    try {
      const saved = await storage.saveExamRoutineSettings({
        routineUrl,
        routineLabel,
        semester,
        updatedBy: user.email,
      });
      res.json(saved);
    } catch (err) {
      res.status(500).json({ message: "Failed to save routine settings" });
    }
  });

  app.get("/api/routine/data", async (req, res) => {
    try {
      const settings = await storage.getExamRoutineSettings();
      if (!settings) return res.json({ rows: [], settings: null });

      // Extract sheet ID from Google Sheets URL
      const match = settings.routineUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      if (!match) return res.status(400).json({ message: "Invalid Google Sheets URL" });

      const sheetId = match[1];
      const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=0`;

      const response = await fetch(csvUrl);
      if (!response.ok) {
        return res.status(502).json({ message: "Could not fetch the routine sheet. Make sure it is publicly accessible." });
      }

      const csvText = await response.text();

      // Parse CSV manually
      const lines = csvText.trim().split("\n");
      if (lines.length < 2) return res.json({ rows: [], settings });

      const headers = lines[0].split(",").map(h => h.trim().replace(/"/g, "").toLowerCase());
      const rows = lines.slice(1).map(line => {
        // Handle quoted commas in CSV
        const cols: string[] = [];
        let current = "";
        let inQuotes = false;
        for (const char of line) {
          if (char === '"') { inQuotes = !inQuotes; }
          else if (char === "," && !inQuotes) { cols.push(current.trim()); current = ""; }
          else { current += char; }
        }
        cols.push(current.trim());

        const row: Record<string, string> = {};
        headers.forEach((h, i) => { row[h] = (cols[i] || "").replace(/"/g, "").trim(); });
        return row;
      }).filter(row => Object.values(row).some(v => v !== ""));

      res.json({ rows, settings });
    } catch (err) {
      console.error("Routine data fetch error:", err);
      res.status(500).json({ message: "Failed to fetch routine data" });
    }
  });
  
  return httpServer;
}
