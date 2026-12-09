"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { signInDemo } from "@/lib/demo/store";
import { isSupabaseConfigured } from "@/lib/demo/config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

/**
 * Shared sign-in / sign-up card. `/auth/login` renders it in sign-in mode
 * and `/auth/signup` in sign-up mode so both URLs work (the signup URL used
 * to 404). The in-card toggle still switches modes without a navigation.
 */
export function AuthCard({ initialMode = "login" }: { initialMode?: "login" | "signup" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignUp, setIsSignUp] = useState(initialMode === "signup");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { toast } = useToast();
  const demoMode = !isSupabaseConfigured();
  const supabase = demoMode ? null : createClient();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (demoMode) {
        // No Supabase configured — sign in to the local demo workspace.
        signInDemo(email);
        toast({
          title: "Welcome to your studio",
          description: "You're in demo mode — everything is stored locally in this browser.",
        });
        router.push("/dashboard");
        return;
      }

      if (!supabase) throw new Error("Authentication is not configured.");

      if (isSignUp) {
        // Real mode: server route creates a confirmed account and signs in
        // via SSR cookies (no "check your email" step).
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Sign up failed");
        toast({
          title: "Account created",
          description: "Welcome to your studio — your workspace is ready.",
        });
        router.push("/dashboard");
        router.refresh();
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        router.push("/dashboard");
        router.refresh();
      }
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        {/* Page-level heading: auth pages must expose exactly one h1 for
            screen readers and SEO. */}
        <h1 className="text-2xl font-semibold leading-none tracking-tight">
          {isSignUp ? "Create account" : "Welcome back"}
        </h1>
        <CardDescription>
          {isSignUp ? "Start your LinkedIn studio — free" : "Sign in to My LinkedIn Studio"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" placeholder="you@example.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" placeholder="••••••••" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? (isSignUp ? "Creating account..." : "Signing in...") : (isSignUp ? "Create account" : "Sign in")}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="flex flex-col space-y-2">
        <Button
          variant="outline"
          className="w-full"
          onClick={() => setIsSignUp((p) => !p)}
        >
          {isSignUp ? "Already have an account? Sign in" : "Don't have an account? Sign up"}
        </Button>
        <p className="text-xs text-muted-foreground text-center">
          {demoMode
            ? "Demo mode: create any account to explore the app."
            : "Free account — your data stays private to you."}
        </p>
      </CardFooter>
    </Card>
  );
}
