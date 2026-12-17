"use client";

import { Loader2 } from "lucide-react";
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
import { signInAction, startGoogleOAuthAction } from "@/server/actions/auth";

/**
 * Sign-in form — the "welcome back" path.
 *
 * Deliberately lean: returning visitors only need their email and password.
 * Registration is a different form (`register-form.tsx`) with its own fields,
 * password requirements and confirmation step.
 */
export function LoginForm({
  initialError,
  next,
}: {
  initialError?: string;
  next: string;
}) {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const emailValue = email.trim();
    if (!emailValue) {
      setError("Enter your email address.");
      return;
    }
    if (password.length === 0) {
      setError("Enter your password.");
      return;
    }

    setPending(true);

    try {
      const result = await signInAction({ email: emailValue, password, next });
      if (!result.ok) {
        setError(result.error);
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

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <EmailField value={email} onChange={setEmail} autoFocus />

        <PasswordField
          id="password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          maxLength={1024}
        />

        <FormError error={error} />

        <Button type="submit" size="lg" disabled={pending} aria-busy={pending} className="h-10">
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Signing in…
            </>
          ) : (
            "Sign in"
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
        Continue with Google
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        New to Kairos?{" "}
        <Link
          href={`/register?next=${encodeURIComponent(next)}`}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
