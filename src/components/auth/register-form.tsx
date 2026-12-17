"use client";

import { Check, Loader2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import {
  EmailField,
  FormError,
  GoogleMark,
  OrDivider,
  PasswordField,
} from "@/components/auth/form-fields";
import { Button } from "@/components/ui/button";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordProblem,
} from "@/lib/auth-rules";
import { cn } from "@/lib/utils";
import { signUpAction, startGoogleOAuthAction } from "@/server/actions/auth";

/**
 * Registration form — a different flow from sign-in on purpose:
 *
 * - the password is **chosen** here, so the policy is shown live while typing;
 * - the password is typed **twice** to catch a typo before it becomes a locked
 *   account;
 * - a successful sign-up may hand off to the "check your inbox" confirmation
 *   panel instead of navigating straight into the workspace.
 */
export function RegisterForm({
  initialError,
  next,
}: {
  initialError?: string;
  next: string;
}) {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);

  const mismatch = confirm.length > 0 && confirm !== password;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const emailValue = email.trim();
    if (!emailValue) {
      setError("Enter your email address.");
      return;
    }

    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }

    setPending(true);

    try {
      const result = await signUpAction({ email: emailValue, password, next });
      if (!result.ok) {
        setError(result.error);
        return;
      }

      // With "Confirm email" on there is no session yet — the account only
      // becomes usable once the link is clicked. Hand off to sign-in rather
      // than pretending the user is logged in.
      if (result.data?.needsConfirmation) {
        setAwaitingConfirmation(true);
        return;
      }

      router.replace(result.data?.next ?? next);
      router.refresh();
    } catch {
      setError("Could not continue.");
    } finally {
      setPending(false);
    }
  }

  async function onGoogle() {
    setError(null);
    setPending(true);

    try {
      const result = await startGoogleOAuthAction({ next });
      if (!result.ok) {
        setError(result.error);
        setPending(false);
        return;
      }
      if (!result.data?.url) {
        setError("Could not reach Google.");
        setPending(false);
        return;
      }

      // The browser is navigating to Google: leave the button disabled.
      window.location.assign(result.data.url);
    } catch {
      setError("Could not reach Google.");
      setPending(false);
    }
  }

  // ---- registered, now waiting for the confirmation email -----------------
  if (awaitingConfirmation) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-primary/40 bg-primary/10 px-4 py-3.5"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
            <MailCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-medium">Check your inbox</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              We sent a confirmation link to{" "}
              <span className="font-medium text-foreground">{email.trim()}</span>. Open it,
              then sign in.
            </p>
          </div>
        </div>

        <Button asChild size="lg" className="h-10">
          <Link href={`/login?next=${encodeURIComponent(next)}`}>Go to sign in</Link>
        </Button>

        <button
          type="button"
          onClick={() => setAwaitingConfirmation(false)}
          className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Use a different email address
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <EmailField value={email} onChange={setEmail} autoFocus />

        <div className="flex flex-col gap-2">
          <PasswordField
            id="password"
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={PASSWORD_MAX_LENGTH}
          />
          <PasswordRequirements password={password} />
        </div>

        <div className="flex flex-col gap-2">
          <PasswordField
            id="confirm-password"
            label="Confirm password"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={PASSWORD_MAX_LENGTH}
            invalid={mismatch}
          />
          <div aria-live="polite" aria-atomic="true">
            {mismatch ? (
              <p className="text-xs text-destructive">Passwords do not match.</p>
            ) : null}
          </div>
        </div>

        <FormError error={error} />

        <Button type="submit" size="lg" disabled={pending} aria-busy={pending} className="h-10">
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Creating your account…
            </>
          ) : (
            "Create account"
          )}
        </Button>
      </form>

      <OrDivider />

      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-10"
        onClick={onGoogle}
        disabled={pending}
      >
        <GoogleMark />
        Sign up with Google
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href={`/login?next=${encodeURIComponent(next)}`}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

/**
 * The password rules the server enforces, shown as a live checklist so the user
 * knows before submitting — not as an error afterwards.
 */
function PasswordRequirements({ password }: { password: string }) {
  const checks = [
    {
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      met: password.length >= PASSWORD_MIN_LENGTH,
    },
    {
      label: `At most ${PASSWORD_MAX_LENGTH} characters`,
      met: password.length <= PASSWORD_MAX_LENGTH,
    },
    {
      label: "Includes a non-space character",
      met: password.trim().length > 0,
    },
  ];

  return (
    <ul
      aria-label="Password requirements"
      className="flex flex-col gap-1 rounded-md border border-border bg-muted/30 px-3 py-2"
    >
      {checks.map(({ label, met }) => (
        <li
          key={label}
          className={cn(
            "flex items-center gap-1.5 text-xs transition-colors",
            met ? "text-primary" : "text-muted-foreground",
          )}
        >
          <Check
            className={cn("h-3.5 w-3.5 shrink-0", met ? "opacity-100" : "opacity-30")}
            aria-hidden="true"
          />
          <span>
            {label}
            <span className="sr-only">{met ? " — met" : " — not met yet"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
