"use client";

import { Loader2, Lock } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	type ClineGitHubRepository,
	fetchGitHubInstallUrl,
	findGitHubIntegration,
	listClineGitHubRepositories,
	listClineIntegrations,
} from "@/lib/cline-integrations";
import { openExternalUrl } from "@/lib/desktop-client";

export const GITHUB_INSTALL_POLL_INTERVAL_MS = 3_000;

type GitHubStepPhase = "checking" | "connect" | "waiting" | "connected";

function GitHubMark() {
	return (
		<svg
			aria-label="GitHub"
			fill="currentColor"
			height={16}
			role="img"
			viewBox="0 0 24 24"
			width={16}
			xmlns="http://www.w3.org/2000/svg"
		>
			<title>GitHub</title>
			<path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
		</svg>
	);
}

/**
 * Onboarding step shown after a Cline account connects: offer to install the
 * Cline GitHub App. The step checks the account's integrations first and
 * advances silently when GitHub is already connected (or the account cannot
 * be resolved), matching the dashboard onboarding flow. Connecting opens the
 * install page in the external browser; the step polls the integrations list
 * until the installation lands, then shows the accessible repositories.
 */
export function GitHubConnectStep({ onContinue }: { onContinue: () => void }) {
	const [phase, setPhase] = useState<GitHubStepPhase>("checking");
	const [connectError, setConnectError] = useState<string | null>(null);
	const [repos, setRepos] = useState<ClineGitHubRepository[] | null>(null);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			try {
				const result = await listClineIntegrations();
				if (cancelled) {
					return;
				}
				if (
					result.status === "not-authenticated" ||
					findGitHubIntegration(result.integrations)
				) {
					onContinue();
					return;
				}
				setPhase("connect");
			} catch {
				// The check is best-effort: connecting may still work, and the
				// step can always be skipped.
				if (!cancelled) {
					setPhase("connect");
				}
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [onContinue]);

	// The install finishes in the external browser, which cannot navigate the
	// app back, so poll the integrations list until the installation lands.
	useEffect(() => {
		if (phase !== "waiting") {
			return;
		}
		let cancelled = false;
		let inFlight = false;
		const interval = setInterval(() => {
			if (inFlight) {
				return;
			}
			inFlight = true;
			void (async () => {
				try {
					const result = await listClineIntegrations();
					if (cancelled || result.status !== "ok") {
						return;
					}
					if (findGitHubIntegration(result.integrations)) {
						setPhase("connected");
					}
				} catch {
					// Transient failures keep polling; the user can skip anytime.
				} finally {
					inFlight = false;
				}
			})();
		}, GITHUB_INSTALL_POLL_INTERVAL_MS);
		return () => {
			cancelled = true;
			clearInterval(interval);
		};
	}, [phase]);

	useEffect(() => {
		if (phase !== "connected") {
			return;
		}
		let cancelled = false;
		listClineGitHubRepositories()
			.then((result) => {
				if (!cancelled) {
					setRepos(result);
				}
			})
			.catch(() => {
				// The list is confirmation-only; the connection itself succeeded.
				if (!cancelled) {
					setRepos([]);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [phase]);

	const connect = useCallback(async () => {
		setConnectError(null);
		setPhase("waiting");
		try {
			const url = await fetchGitHubInstallUrl();
			await openExternalUrl(url);
		} catch (error) {
			setConnectError(error instanceof Error ? error.message : String(error));
			setPhase("connect");
		}
	}, []);

	if (phase === "checking") {
		return (
			<output
				aria-label="Checking GitHub connection"
				className="flex items-center justify-center py-16"
			>
				<Loader2 className="size-6 animate-spin text-muted-foreground" />
			</output>
		);
	}

	return (
		<>
			<h1 className="text-2xl font-semibold tracking-tight text-foreground">
				Connect GitHub
			</h1>
			<p className="mt-2 text-sm text-muted-foreground">
				Grant Cline access to your GitHub repositories to supercharge it with
				real-world context. You can always do this later from your dashboard.
			</p>

			<div className="mt-6 rounded-2xl border border-border/70 bg-background/60 p-4">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div className="flex items-center gap-3">
						<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
							<GitHubMark />
						</span>
						<div className="flex items-center gap-2">
							<p className="text-base font-semibold text-foreground">GitHub</p>
							{phase === "connected" ? (
								<Badge
									className="bg-primary/15 text-primary"
									variant="secondary"
								>
									Connected
								</Badge>
							) : (
								<Badge variant="secondary">Not connected</Badge>
							)}
						</div>
					</div>
					{phase === "connect" ? (
						<Button
							className="rounded-full"
							onClick={() => void connect()}
							type="button"
						>
							Connect GitHub
						</Button>
					) : null}
				</div>

				{phase === "waiting" ? (
					<div className="mt-3 flex flex-wrap items-center gap-3">
						<p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
							<Loader2 className="size-4 animate-spin" />
							Finish installing the Cline GitHub App in your browser...
						</p>
						<button
							className="text-sm text-muted-foreground transition-colors hover:text-foreground"
							onClick={() => setPhase("connect")}
							type="button"
						>
							Cancel
						</button>
					</div>
				) : null}

				{connectError ? (
					<p className="mt-2 text-xs text-destructive" role="alert">
						Failed to start the GitHub connection: {connectError}
					</p>
				) : null}

				{phase === "connected" ? (
					<div className="mt-4 border-t border-border/70 pt-3">
						<p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
							Accessible repositories
							{repos ? (
								<span className="ml-2 font-normal normal-case">
									({repos.length})
								</span>
							) : null}
						</p>
						{repos === null ? (
							<p className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground">
								<Loader2 className="size-4 animate-spin" />
								Loading repositories...
							</p>
						) : repos.length > 0 ? (
							<ul className="mt-2 flex max-h-40 flex-col gap-1 overflow-y-auto pr-1">
								{repos.map((repo) => (
									<li
										className="flex items-center gap-2 text-sm text-foreground"
										key={repo.id ?? repo.full_name}
									>
										<Lock
											aria-hidden="true"
											className={
												repo.private
													? "size-3 shrink-0 text-muted-foreground"
													: "size-3 shrink-0 text-transparent"
											}
										/>
										<span className="truncate">
											{repo.full_name ?? repo.name}
										</span>
									</li>
								))}
							</ul>
						) : (
							<p className="mt-2 text-sm text-muted-foreground">
								No repositories found. You may need to grant access in your
								GitHub App settings.
							</p>
						)}
					</div>
				) : null}
			</div>

			<div className="mt-5 flex justify-center">
				{phase === "connected" ? (
					<Button
						className="h-11 w-full rounded-full text-base"
						onClick={onContinue}
						type="button"
					>
						Continue
					</Button>
				) : (
					<button
						className="text-sm text-muted-foreground transition-colors hover:text-foreground"
						onClick={onContinue}
						type="button"
					>
						Skip for now
					</button>
				)}
			</div>
		</>
	);
}
