"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2, Sparkles, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { useProductTourOptional } from "@/components/onboarding/product-tour-provider";
import { useTheme } from "@/components/theme/theme-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQueryError } from "@/lib/api-client";
import { fileToAvatar, PROFILE_QUERY_KEY, useProfile, useProfileApi, type Profile } from "@/lib/profile";
import { UserAvatar } from "@/components/auth/user-avatar";

function PhotoCard({ profile }: { profile: Profile }) {
  const api = useProfileApi();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const setAvatarUrl = (avatarUrl: string | null) =>
    queryClient.setQueryData<Profile>(PROFILE_QUERY_KEY, (old) => (old ? { ...old, avatarUrl } : old));
  const upload = useMutation({
    mutationFn: async (file: File) => (await api.setAvatar(await fileToAvatar(file))).data.avatarUrl,
    onSuccess: setAvatarUrl,
  });
  const remove = useMutation({ mutationFn: api.removeAvatar, onSuccess: () => setAvatarUrl(null) });
  const busy = upload.isPending || remove.isPending;
  const error = upload.error ?? remove.error;

  return (
    <div className="flex flex-wrap items-center gap-5">
      <UserAvatar name={profile.fullName ?? undefined} email={profile.email} src={profile.avatarUrl} className="h-20 w-20 text-2xl" />
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Choose a profile photo"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ""; // so picking the same file again still fires
              if (file) upload.mutate(file);
            }}
          />
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            {upload.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            {profile.avatarUrl ? "Change photo" : "Add photo"}
          </Button>
          {profile.avatarUrl && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => remove.mutate()}>
              <Trash2 className="h-4 w-4" />
              Remove
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">PNG, JPEG or WebP. We crop it to a square.</p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {formatQueryError(error, "Could not update your photo.")}
          </p>
        )}
      </div>
    </div>
  );
}

function DetailsForm({ profile }: { profile: Profile }) {
  const api = useProfileApi();
  const queryClient = useQueryClient();
  const [name, setName] = useState(profile.fullName ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  useEffect(() => {
    setName(profile.fullName ?? "");
    setPhone(profile.phone ?? "");
  }, [profile.fullName, profile.phone]);

  const changes = {
    ...(name.trim() !== (profile.fullName ?? "") ? { fullName: name.trim() } : {}),
    ...(phone.trim() !== (profile.phone ?? "") ? { phone: phone.trim() || null } : {}),
  };
  const dirty = Object.keys(changes).length > 0;
  const save = useMutation({
    mutationFn: () => api.update(changes),
    onSuccess: ({ data }) => {
      queryClient.setQueryData<Profile>(PROFILE_QUERY_KEY, (old) => (old ? { ...old, ...data } : old));
      void queryClient.invalidateQueries({ queryKey: ["me"], exact: true });
    },
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm font-medium">
          <span>Full name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required autoComplete="name" />
        </label>
        <label className="space-y-1.5 text-sm font-medium">
          <span>Phone</span>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" placeholder="+14155551234" autoComplete="tel" />
          <span className="block text-xs font-normal text-muted-foreground">With country code. Used for click-to-call and SMS alerts.</span>
        </label>
        <label className="space-y-1.5 text-sm font-medium">
          <span>Email</span>
          <Input value={profile.email} readOnly disabled />
        </label>
        <div className="space-y-1.5 text-sm">
          <p className="font-medium">Role</p>
          <p className="py-2 capitalize text-muted-foreground">
            {profile.role ?? "Member"} · since {new Date(profile.memberSince).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </p>
        </div>
      </div>
      {save.isError && <Alert variant="error">{formatQueryError(save.error, "Could not save your details.")}</Alert>}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={!dirty || !name.trim() || save.isPending}>
          {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Save changes
        </Button>
        {save.isSuccess && !dirty && (
          <p role="status" className="text-sm text-success">
            Saved
          </p>
        )}
      </div>
    </form>
  );
}

const THEMES = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "Match my device"],
] as const;

function PreferencesCard() {
  const { theme, setTheme } = useTheme();
  const tour = useProductTourOptional();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Preferences</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Appearance</legend>
          <div className="flex flex-wrap gap-2">
            {THEMES.map(([value, label]) => (
              <Button key={value} type="button" size="sm" variant={theme === value ? "default" : "outline"} aria-pressed={theme === value} onClick={() => setTheme(value)}>
                {label}
              </Button>
            ))}
          </div>
        </fieldset>
        {tour && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Product tour</p>
            <Button type="button" size="sm" variant="outline" onClick={() => tour.restartTour()}>
              <Sparkles className="h-4 w-4" />
              Take the tour again
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function ProfilePage() {
  const profile = useProfile();
  return (
    <PageShell data-testid="page-profile" width="wide">
      <PageHeader title="Profile" description="Your details and preferences." />
      {profile.isError && (
        <Alert variant="error" onRetry={() => profile.refetch()}>
          {formatQueryError(profile.error, "Could not load your profile.")}
        </Alert>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {profile.isLoading && <Skeleton className="h-72 w-full rounded-xl" />}
        {profile.data && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Your details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <PhotoCard profile={profile.data} />
              <DetailsForm profile={profile.data} />
            </CardContent>
          </Card>
        )}
        <PreferencesCard />
      </div>
    </PageShell>
  );
}
