"use client";

import { useCallback, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Users2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination } from "@/components/ui/pagination";
import { SearchField } from "@/components/ui/search-field";
import { ContactFormSheet } from "@/components/crm/contact-form-sheet";
import { ContactCard } from "@/components/crm/contact-card";
import { useConfirm } from "@/components/ui/confirm";
import { useCompaniesApi } from "@/lib/crm/companies";
import type { Contact } from "@/types/crm";
import { useContactsApi } from "@/lib/crm/contacts";
import { useAuthReady, formatQueryError } from "@/lib/api-client";
import { useWorkspaceRole, isForbiddenError } from "@/lib/workspace-role";

const PAGE_SIZE = 25;

export default function ContactsPage() {
  const queryClient = useQueryClient();
  const contactsApi = useContactsApi();
  const companiesApi = useCompaniesApi();
  const confirm = useConfirm();
  const authReady = useAuthReady();
  const { canDelete } = useWorkspaceRole();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const onSearch = useCallback((value: string) => {
    setSearch(value);
    setPage(0);
  }, []);

  const contacts = useQuery({
    queryKey: ["crm", "contacts", { search, page }],
    queryFn: () => contactsApi.list({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, search: search || undefined }),
    enabled: authReady,
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (id: string) => contactsApi.remove(id),
    onSuccess: () => {
      setDeleteError(null);
      queryClient.invalidateQueries({ queryKey: ["crm", "contacts"] });
    },
    onError: (err) => {
      setDeleteError(
        isForbiddenError(err)
          ? "You don't have permission to delete this — ask a workspace admin or owner."
          : formatQueryError(err, "Could not delete this contact.")
      );
    },
  });

  const rows = useMemo(() => contacts.data?.data ?? [], [contacts.data]);

  // The list returns only company ids; load the companies on this page, sharing their detail cache.
  const companyIds = useMemo(() => Array.from(new Set(rows.flatMap((c) => (c.companyId ? [c.companyId] : [])))), [rows]);
  const companyQueries = useQueries({
    queries: companyIds.map((id) => ({
      queryKey: ["crm", "companies", id],
      queryFn: () => companiesApi.get(id),
      enabled: authReady,
      staleTime: 5 * 60_000,
    })),
  });
  const companies = new Map(companyIds.map((id, i) => [id, companyQueries[i]?.data] as const));

  const confirmRemove = async (contact: Contact) => {
    const ok = await confirm({
      title: `Delete ${contact.firstName} ${contact.lastName ?? ""}`.trim() + "?",
      description: "They are removed from your CRM.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (ok !== null) remove.mutate(contact.id);
  };

  return (
    <PageShell data-testid="page-crm-contacts">
      <PageHeader
        title="Contacts"
        description="The people you sell to."
        actions={
          <Button data-testid="create-contact-button" onClick={() => setSheetOpen(true)}>
            <Plus className="h-4 w-4" />
            New contact
          </Button>
        }
      />

      {contacts.isError && (
        <Alert variant="error" onRetry={() => contacts.refetch()}>
          {formatQueryError(contacts.error, "Could not load contacts.")}
        </Alert>
      )}
      {deleteError && <Alert variant="warning" dismissible>{deleteError}</Alert>}

      <SearchField onSearch={onSearch} placeholder="Search contacts by name or email" />

      {contacts.isLoading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(280px,100%),1fr))] gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full rounded-2xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <div className="rounded-full bg-muted p-4">
              <Users2 className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="font-medium">{search ? "No contacts match your search" : "No contacts yet"}</p>
            <p className="max-w-sm text-sm text-muted-foreground">Add a contact to start tracking your relationships.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(280px,100%),1fr))] gap-4">
          {rows.map((contact) => (
            <ContactCard
              key={contact.id}
              contact={contact}
              company={companies.get(contact.companyId ?? "")}
              onDelete={canDelete ? () => confirmRemove(contact) : undefined}
              deleting={remove.isPending && remove.variables === contact.id}
            />
          ))}
        </div>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={contacts.data?.total ?? 0} onPageChange={setPage} disabled={contacts.isFetching} label="contacts" />

      <ContactFormSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </PageShell>
  );
}
