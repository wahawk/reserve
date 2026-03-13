/**
 * GitHub integration routes.
 * Uses Replit Connectors SDK to make authenticated GitHub API calls.
 *
 * Endpoints:
 *   GET /api/github/repos       — list the user's repositories
 *   GET /api/github/issues      — list issues for a given repo (?owner=&repo=)
 *   POST /api/github/issues     — create an issue ({ owner, repo, title, body?, labels? })
 *
 * The intent: you can log a reservation note, an inconclusive calibration result, etc.
 * directly to a GitHub issue for easy tracking outside the app.
 */

import { Router } from "express";
import { ReplitConnectors } from "@replit/connectors-sdk";

const router = Router();
const connectors = new ReplitConnectors();

// GET /api/github/repos — list repos for the authenticated user
router.get("/github/repos", async (req, res): Promise<void> => {
  try {
    const response = await connectors.proxy("github", "/user/repos?sort=updated&per_page=50&type=all");
    if (!response.ok) {
      const text = await response.text();
      res.status(response.status).json({ error: "GitHub API error", details: text });
      return;
    }
    const repos = await response.json() as unknown[];
    res.json(repos);
  } catch (err) {
    console.error("[GitHub] /repos error:", err);
    res.status(500).json({ error: "Failed to reach GitHub" });
  }
});

// GET /api/github/issues?owner=&repo= — list open issues for a repo
router.get("/github/issues", async (req, res): Promise<void> => {
  const { owner, repo } = req.query as { owner?: string; repo?: string };
  if (!owner || !repo) {
    res.status(400).json({ error: "owner and repo query params are required" });
    return;
  }
  try {
    const response = await connectors.proxy("github", `/repos/${owner}/${repo}/issues?state=open&per_page=50`);
    if (!response.ok) {
      const text = await response.text();
      res.status(response.status).json({ error: "GitHub API error", details: text });
      return;
    }
    const issues = await response.json() as unknown[];
    res.json(issues);
  } catch (err) {
    console.error("[GitHub] /issues error:", err);
    res.status(500).json({ error: "Failed to reach GitHub" });
  }
});

// POST /api/github/issues — create a new issue
router.post("/github/issues", async (req, res): Promise<void> => {
  const { owner, repo, title, body, labels } = req.body as {
    owner: string;
    repo: string;
    title: string;
    body?: string;
    labels?: string[];
  };
  if (!owner || !repo || !title) {
    res.status(400).json({ error: "owner, repo, and title are required" });
    return;
  }
  try {
    const response = await connectors.proxy("github", `/repos/${owner}/${repo}/issues`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, body: body ?? "", labels: labels ?? [] }),
    });
    if (!response.ok) {
      const text = await response.text();
      res.status(response.status).json({ error: "GitHub API error", details: text });
      return;
    }
    const issue = await response.json() as { html_url: string; number: number };
    res.json({ issue, url: issue.html_url });
  } catch (err) {
    console.error("[GitHub] POST /issues error:", err);
    res.status(500).json({ error: "Failed to create GitHub issue" });
  }
});

export default router;
