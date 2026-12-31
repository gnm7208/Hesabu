import { AlertCircle, ArrowLeft, FileText, HandCoins, Palette, Receipt, RefreshCw, Users } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrearsPanel } from "../components/group/ArrearsPanel";
import { ContributionsPanel } from "../components/group/ContributionsPanel";
import { GroupSummary } from "../components/group/GroupSummary";
import { ThemePicker } from "../components/group/ThemePicker";
import { LoansPanel } from "../components/group/LoansPanel";
import { MembersPanel } from "../components/group/MembersPanel";
import { PayoutsPanel } from "../components/group/PayoutsPanel";
import { StatementsPanel } from "../components/group/StatementsPanel";
import { LedgerHeadline } from "../components/ledger/LedgerHeadline";
import { LedgerMembers } from "../components/ledger/LedgerMembers";
import { ThemeBackdrop } from "../components/ThemeBackdrop";
import { Button } from "../components/ui/Button";
import { Skeleton } from "../components/ui/Feedback";
import { SideNav, type NavItem } from "../components/ui/SideNav";
import { useAppearance } from "../hooks/useAppearance";
import { useAuth } from "../hooks/useAuth";
import { useArrears, useContributions } from "../hooks/useContributions";
import { useGroup } from "../hooks/useGroups";
import { useLoans } from "../hooks/useLoans";
import { useMembers } from "../hooks/useMembers";
import { usePayouts } from "../hooks/usePayouts";
import { today } from "../lib/dates";
import { formatCents } from "../lib/money";
import { getTheme, themeVars } from "../lib/themes";

type Tab = "members" | "contributions" | "arrears" | "payouts" | "loans" | "statements";

const LEDGER_TABS: { id: Tab; label: string }[] = [
  { id: "members", label: "Members" },
  { id: "contributions", label: "Payments" },
  { id: "payouts", label: "Payouts" },
  { id: "loans", label: "Loans" },
  { id: "statements", label: "Statements" },
];

export function GroupDetail() {
  const { groupId } = useParams<{ groupId: string }>();
  const { user } = useAuth();
  const { data: group, isLoading } = useGroup(groupId);
  const { data: members } = useMembers(groupId ?? "");
  const { data: contributions } = useContributions(groupId ?? "");
  const { data: arrears } = useArrears(groupId ?? "");
  const { data: payouts } = usePayouts(groupId ?? "");
  const { data: loans } = useLoans(groupId ?? "");
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const [openMember, setOpenMember] = useState<string | null>(null);
  const [pickingTheme, setPickingTheme] = useState(false);
  const { resolved, look } = useAppearance();
  const ledger = look === "ledger";

  function openTab(next: Tab) {
    setTab(next);
    setOpenMember(null);
  }

  if (!groupId) return null;
  if (isLoading || !group) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-7 w-52" />
        <Skeleton className="h-4 w-40" />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const isTreasurer =
    members?.some((m) => m.user_id === user?.id && m.role === "treasurer") ?? false;

  const unmatched = (contributions ?? []).filter(
    (c) => c.match_confidence === "unmatched",
  ).length;
  const behind = (arrears ?? []).filter((r) => r.arrears_cents > 0).length;

  const payoutsDue = (payouts ?? []).filter((p) => !p.paid_on && p.due_on <= today()).length;
  const loansOverdue = (loans ?? []).filter((l) => l.overdue_cents > 0).length;

  // Counts live on the nav so the work waiting in each view is visible without
  // opening it — the unmatched queue especially, which is the treasurer's job.
  const classicItems: NavItem<Tab>[] = [
    {
      id: "contributions",
      label: "Ledger",
      icon: Receipt,
      count: unmatched,
      attention: unmatched > 0,
    },
    { id: "arrears", label: "Arrears", icon: AlertCircle, count: behind, attention: behind > 0 },
    { id: "payouts", label: "Payouts", icon: RefreshCw, count: payoutsDue, attention: payoutsDue > 0 },
    { id: "loans", label: "Loans", icon: HandCoins, count: loansOverdue, attention: loansOverdue > 0 },
    { id: "statements", label: "Statements", icon: FileText },
    { id: "members", label: "Members", icon: Users, count: members?.length },
  ];

  // In the ledger look, members and what they owe are one page, and it comes first.
  const navItems = ledger ? LEDGER_TABS.map((t) => ({ ...classicItems.find((i) => i.id === t.id)!, ...t })) : classicItems;
  const wanted = chosenTab ?? navItems[0].id;
  const tab = ledger && wanted === "arrears" ? "members" : wanted;

  const theme = getTheme(group.theme);

  return (
    // Scoping the accent vars here re-tints every chama-* utility in the subtree,
    // so the whole page takes the group's colour without any themed classnames.
    <div style={themeVars(theme, resolved === "dark", look)}>
      {!ledger && <ThemeBackdrop motif={theme.motif} />}

      <Link
        to="/dashboard"
        className="mb-3 inline-flex items-center gap-1.5 rounded text-sm text-ink-500 transition-colors duration-150 hover:text-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chama-500/40"
      >
        <ArrowLeft size={15} />
        All chamas
      </Link>

      <div className="animate-rise mb-6 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-display text-ink-900">{group.name}</h1>
          <p className="mt-1 text-sm text-ink-500">
            <span className="font-medium text-ink-700">
              {formatCents(group.contribution_amount_cents, group.currency)}
            </span>{" "}
            / {group.contribution_frequency} · {group.currency}
          </p>
        </div>
        {isTreasurer && !ledger && (
          <Button
            variant={pickingTheme ? "primary" : "secondary"}
            onClick={() => setPickingTheme((v) => !v)}
            aria-label="Theme"
            aria-expanded={pickingTheme}
            className="min-h-9 shrink-0"
          >
            <Palette size={15} />
            <span className="hidden sm:inline">Theme</span>
          </Button>
        )}
      </div>

      {pickingTheme && !ledger && (
        <ThemePicker
          groupId={groupId}
          current={group.theme}
          onClose={() => setPickingTheme(false)}
        />
      )}

      {ledger ? (
        tab === "members" && !openMember && (
          <LedgerHeadline groupId={groupId} currency={group.currency} onUnmatched={() => setTab("contributions")} />
        )
      ) : (
        <GroupSummary groupId={groupId} currency={group.currency} />
      )}

      <div className="flex flex-col gap-5 lg:flex-row lg:gap-7">
        <nav className="lg:w-52 lg:shrink-0">
          <div className="lg:sticky lg:top-20">
            <SideNav items={navItems} value={tab} onChange={openTab} />
          </div>
        </nav>

        {/* min-w-0 so a wide ledger row scrolls inside the column instead of
            stretching the flex parent and pushing the rail off-screen. */}
        <div key={tab} className="animate-rise min-w-0 flex-1">
          {tab === "members" &&
            (ledger ? (
              <LedgerMembers group={group} isTreasurer={isTreasurer} open={openMember} onOpen={setOpenMember} />
            ) : (
              <MembersPanel groupId={groupId} isTreasurer={isTreasurer} />
            ))}
          {tab === "contributions" && (
            <ContributionsPanel groupId={groupId} group={group} isTreasurer={isTreasurer} />
          )}
          {tab === "arrears" && (
            <ArrearsPanel
              groupId={groupId}
              groupName={group.name}
              currency={group.currency}
              isTreasurer={isTreasurer}
            />
          )}
          {tab === "payouts" && <PayoutsPanel group={group} isTreasurer={isTreasurer} />}
          {tab === "loans" && <LoansPanel group={group} isTreasurer={isTreasurer} />}
          {tab === "statements" && (
            <StatementsPanel
              groupId={groupId}
              groupName={group.name}
              currency={group.currency}
              isTreasurer={isTreasurer}
            />
          )}
        </div>
      </div>
    </div>
  );
}
