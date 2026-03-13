import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Github, ExternalLink, Plus, Check, AlertTriangle, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";

type GitHubRepo = {
  id: number;
  full_name: string;
  name: string;
  owner: { login: string };
  description: string | null;
  private: boolean;
  html_url: string;
  updated_at: string;
};

type GitHubIssue = {
  id: number;
  number: number;
  title: string;
  html_url: string;
  created_at: string;
  state: string;
  labels: { name: string; color: string }[];
};

const STORAGE_KEY = "reserve_github_repo";

function getSavedRepo(): { owner: string; repo: string } | null {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val ? JSON.parse(val) : null;
  } catch { return null; }
}

function saveRepo(owner: string, repo: string) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ owner, repo }));
}

export default function GitHubPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [selectedRepo, setSelectedRepo] = useState<{ owner: string; repo: string } | null>(getSavedRepo);
  const [showRepoList, setShowRepoList] = useState(false);
  const [issueTitle, setIssueTitle] = useState("");
  const [issueBody, setIssueBody] = useState("");

  // Fetch repos
  const { data: repos = [], isLoading: reposLoading, error: reposError } = useQuery<GitHubRepo[]>({
    queryKey: ["github-repos"],
    queryFn: async () => {
      const res = await fetch("/api/github/repos");
      if (!res.ok) throw new Error("Could not load repos");
      return res.json();
    },
  });

  // Fetch issues for selected repo
  const { data: issues = [], isLoading: issuesLoading } = useQuery<GitHubIssue[]>({
    queryKey: ["github-issues", selectedRepo?.owner, selectedRepo?.repo],
    queryFn: async () => {
      if (!selectedRepo) return [];
      const res = await fetch(`/api/github/issues?owner=${selectedRepo.owner}&repo=${selectedRepo.repo}`);
      if (!res.ok) throw new Error("Could not load issues");
      return res.json();
    },
    enabled: !!selectedRepo,
  });

  // Create issue mutation
  const createIssue = useMutation({
    mutationFn: async ({ title, body }: { title: string; body: string }) => {
      if (!selectedRepo) throw new Error("No repo selected");
      const res = await fetch("/api/github/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: selectedRepo.owner,
          repo: selectedRepo.repo,
          title,
          body,
          labels: ["reserve-app"],
        }),
      });
      const data = await res.json() as { issue: { html_url: string; number: number }; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Failed to create issue");
      return data;
    },
    onSuccess: (data) => {
      toast({
        title: "Issue created",
        description: (
          <span>
            <a href={data.issue.html_url} target="_blank" rel="noopener noreferrer" className="underline">
              View #{data.issue.number} on GitHub
            </a>
          </span>
        ) as unknown as string,
      });
      setIssueTitle("");
      setIssueBody("");
      queryClient.invalidateQueries({ queryKey: ["github-issues"] });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to create issue", description: err.message, variant: "destructive" });
    },
  });

  const handleSelectRepo = (repo: GitHubRepo) => {
    const sel = { owner: repo.owner.login, repo: repo.name };
    setSelectedRepo(sel);
    saveRepo(sel.owner, sel.repo);
    setShowRepoList(false);
    queryClient.invalidateQueries({ queryKey: ["github-issues"] });
  };

  return (
    <div className="container max-w-3xl mx-auto px-4 md:px-6 py-10 space-y-8">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <div className="flex items-center gap-3 mb-1">
          <Github className="w-7 h-7" />
          <h1 className="font-serif text-3xl font-bold">GitHub</h1>
        </div>
        <p className="text-muted-foreground">
          Log reservation notes and calibration results directly to a GitHub repo as issues.
        </p>
      </motion.div>

      {/* Repo picker */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Repository</CardTitle>
          <CardDescription>
            Choose which repo Reserve should file issues to.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {reposError ? (
            <div className="flex items-center gap-2 text-sm text-destructive">
              <AlertTriangle className="w-4 h-4" />
              Could not connect to GitHub. Make sure the integration is authorized.
            </div>
          ) : reposLoading ? (
            <p className="text-sm text-muted-foreground">Loading your repositories…</p>
          ) : (
            <>
              <Button
                variant="outline"
                className="w-full justify-between"
                onClick={() => setShowRepoList((v) => !v)}
              >
                <span>
                  {selectedRepo ? (
                    <span className="font-mono text-sm">{selectedRepo.owner}/{selectedRepo.repo}</span>
                  ) : (
                    <span className="text-muted-foreground">Select a repository…</span>
                  )}
                </span>
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              </Button>

              {showRepoList && (
                <div className="border rounded-md divide-y max-h-64 overflow-y-auto">
                  {repos.map((repo) => (
                    <button
                      key={repo.id}
                      className="w-full text-left px-3 py-2 hover:bg-muted/50 flex items-center justify-between gap-2 text-sm"
                      onClick={() => handleSelectRepo(repo)}
                    >
                      <span className="font-mono truncate">{repo.full_name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {repo.private && (
                          <span className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded">private</span>
                        )}
                        {selectedRepo?.repo === repo.name && selectedRepo?.owner === repo.owner.login && (
                          <Check className="w-4 h-4 text-green-500" />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Create issue */}
      {selectedRepo && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Create an Issue</CardTitle>
            <CardDescription>
              Log a reservation tip, a calibration result, or any note to{" "}
              <a
                href={`https://github.com/${selectedRepo.owner}/${selectedRepo.repo}/issues`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-foreground"
              >
                {selectedRepo.owner}/{selectedRepo.repo}
              </a>
              .
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder="Title — e.g. Smyth opens at 09:00 (28 days)"
              value={issueTitle}
              onChange={(e) => setIssueTitle(e.target.value)}
            />
            <textarea
              className="w-full min-h-[100px] rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y"
              placeholder="Optional details, notes, or calibration findings…"
              value={issueBody}
              onChange={(e) => setIssueBody(e.target.value)}
            />
            <Button
              onClick={() => createIssue.mutate({ title: issueTitle, body: issueBody })}
              disabled={!issueTitle.trim() || createIssue.isPending}
            >
              <Plus className="w-4 h-4 mr-2" />
              {createIssue.isPending ? "Creating…" : "Create Issue"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Existing issues */}
      {selectedRepo && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Open Issues</CardTitle>
            <CardDescription>
              Issues in {selectedRepo.owner}/{selectedRepo.repo} tagged from Reserve.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {issuesLoading ? (
              <p className="text-sm text-muted-foreground">Loading issues…</p>
            ) : issues.length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No open issues yet.</p>
            ) : (
              <div className="divide-y">
                {issues.map((issue) => (
                  <div key={issue.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{issue.title}</p>
                      <p className="text-xs text-muted-foreground">
                        #{issue.number} · opened {new Date(issue.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      </p>
                      {issue.labels.length > 0 && (
                        <div className="flex gap-1 mt-1 flex-wrap">
                          {issue.labels.map((l) => (
                            <span
                              key={l.name}
                              className="text-[10px] px-1.5 py-0.5 rounded"
                              style={{ background: `#${l.color}22`, color: `#${l.color}` }}
                            >
                              {l.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <a
                      href={issue.html_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
