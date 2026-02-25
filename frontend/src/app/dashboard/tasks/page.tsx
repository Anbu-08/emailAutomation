"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { useWebsocket } from "@/hooks/use-websocket";
import { apiFetch } from "@/lib/api";
import type {
    EmailTask,
    EmailPayment,
    IntelligenceSummary,
    ScanResponse,
} from "@/types/email-intelligence";
import {
    ListTodo,
    DollarSign,
    Loader2,
    Search,
    Clock,
    AlertTriangle,
    CheckCircle2,
    Circle,
    ArrowUpCircle,
    Mail,
    RefreshCw,
    CalendarDays,
    Tag,
    ChevronDown,
    Sparkles,
    ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

type TabFilter = "all" | "pending" | "in_progress" | "completed";

const PRIORITY_STYLES: Record<string, string> = {
    urgent: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
    high: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
    normal: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
    low: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
};

const STATUS_ICONS: Record<string, typeof Circle> = {
    pending: Circle,
    in_progress: ArrowUpCircle,
    completed: CheckCircle2,
};

const CATEGORY_LABELS: Record<string, string> = {
    document_submission: "📄 Document Submission",
    approval: "✅ Approval Required",
    review: "👀 Review",
    follow_up: "📨 Follow-up",
    payment: "💰 Payment",
    compliance: "📋 Compliance",
    meeting_prep: "📅 Meeting Prep",
    general: "📌 General",
};

function getDaysUntil(dateStr: string | null): string {
    if (!dateStr) return "No deadline";
    const due = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);
    const diff = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diff < 0) return `${Math.abs(diff)}d overdue`;
    if (diff === 0) return "Due today";
    if (diff === 1) return "Due tomorrow";
    return `${diff}d left`;
}

function getDueUrgency(dateStr: string | null): string {
    if (!dateStr) return "";
    const due = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);
    const diff = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diff < 0) return "text-red-600 dark:text-red-400";
    if (diff <= 2) return "text-orange-600 dark:text-orange-400";
    if (diff <= 7) return "text-yellow-600 dark:text-yellow-400";
    return "text-[var(--muted-foreground)]";
}

export default function TasksPage() {
    const accessToken = useAuthStore((s) => s.accessToken);
    const router = useRouter();

    const [tasks, setTasks] = useState<EmailTask[]>([]);
    const [payments, setPayments] = useState<EmailPayment[]>([]);
    const [summary, setSummary] = useState<IntelligenceSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [scanning, setScanning] = useState(false);
    const [scanResult, setScanResult] = useState<ScanResponse | null>(null);
    const [activeTab, setActiveTab] = useState<TabFilter>("all");
    const [view, setView] = useState<"tasks" | "payments">("tasks");

    // Selection state for detail view
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [selectedItem, setSelectedItem] = useState<EmailTask | EmailPayment | null>(null);

    const { lastMessage } = useWebsocket();

    const fetchData = useCallback(async () => {
        if (!accessToken) return;
        setLoading(true);
        try {
            const [tasksData, paymentsData, summaryData] = await Promise.all([
                apiFetch<{ tasks: EmailTask[] }>("/api/intelligence/tasks", { token: accessToken }),
                apiFetch<{ payments: EmailPayment[] }>("/api/intelligence/payments", { token: accessToken }),
                apiFetch<IntelligenceSummary>("/api/intelligence/summary", { token: accessToken }),
            ]);
            setTasks(tasksData.tasks);
            setPayments(paymentsData.payments);
            setSummary(summaryData);
        } catch {
            // ignore
        } finally {
            setLoading(false);
        }
    }, [accessToken]);

    // Listen for real-time updates
    useEffect(() => {
        if (lastMessage?.type === "gmail_update") {
            console.log("Real-time Gmail update received, refreshing tasks...");
            // Optionally we could trigger a scan first
            fetchData();
        }
    }, [lastMessage, fetchData]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    async function handleScan() {
        if (!accessToken || scanning) return;
        setScanning(true);
        setScanResult(null);
        try {
            const result = await apiFetch<ScanResponse>("/api/intelligence/scan", {
                token: accessToken,
                method: "POST",
            });
            setScanResult(result);
            await fetchData();
        } catch {
            // ignore
        } finally {
            setScanning(false);
        }
    }

    async function handleUpdateTaskStatus(taskId: string, newStatus: string) {
        if (!accessToken) return;
        try {
            await apiFetch(`/api/intelligence/tasks/${taskId}`, {
                token: accessToken,
                method: "PATCH",
                body: JSON.stringify({ status: newStatus }),
            });

            // Update local state
            setTasks(prev => prev.map(t => t.id === taskId ? { ...t, status: newStatus as any } : t));
            if (selectedId === taskId && selectedItem) {
                setSelectedItem({ ...selectedItem, status: newStatus as any });
            }

            // Re-fetch summary in background
            apiFetch<IntelligenceSummary>("/api/intelligence/summary", { token: accessToken }).then(setSummary);
        } catch {
            // ignore
        }
    }

    async function handleUpdatePaymentStatus(paymentId: string, newStatus: string) {
        if (!accessToken) return;
        try {
            await apiFetch(`/api/intelligence/payments/${paymentId}`, {
                token: accessToken,
                method: "PATCH",
                body: JSON.stringify({ status: newStatus }),
            });

            // Update local state
            setPayments(prev => prev.map(p => p.id === paymentId ? { ...p, status: newStatus as any } : p));
            if (selectedId === paymentId && selectedItem) {
                setSelectedItem({ ...selectedItem, status: newStatus as any });
            }

            // Re-fetch summary in background
            apiFetch<IntelligenceSummary>("/api/intelligence/summary", { token: accessToken }).then(setSummary);
        } catch {
            // ignore
        }
    }

    const filteredTasks = activeTab === "all" ? tasks : tasks.filter((t) => t.status === activeTab);
    const filteredPayments = activeTab === "all"
        ? payments
        : payments.filter((p) => {
            if (activeTab === "completed") return p.status === "paid";
            if (activeTab === "pending") return p.status === "pending" || p.status === "overdue";
            return true;
        });

    const activeList = view === "tasks" ? filteredTasks : filteredPayments;

    const tabs: { key: TabFilter; label: string; count: number }[] = [
        { key: "all", label: "All", count: view === "tasks" ? tasks.length : payments.length },
        {
            key: "pending",
            label: "Pending",
            count: view === "tasks"
                ? tasks.filter((t) => t.status === "pending").length
                : payments.filter((p) => p.status === "pending" || p.status === "overdue").length,
        },
        {
            key: "in_progress",
            label: "In Progress",
            count: view === "tasks" ? tasks.filter((t) => t.status === "in_progress").length : 0,
        },
        {
            key: "completed",
            label: "Completed",
            count: view === "tasks"
                ? tasks.filter((t) => t.status === "completed").length
                : payments.filter((p) => p.status === "paid").length,
        },
    ];

    function handleSelectItem(item: EmailTask | EmailPayment) {
        setSelectedId(item.id);
        setSelectedItem(item);
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-[var(--foreground)]">Tasks & Payments</h1>
                    <p className="mt-1 text-sm text-[var(--muted-foreground)]">
                        AI-extracted action items from your emails
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={handleScan}
                        disabled={scanning}
                        className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--accent)] transition-colors disabled:opacity-50"
                    >
                        {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                        Sync Emails
                    </button>
                    <button
                        onClick={() => fetchData()}
                        disabled={loading}
                        className="p-2 rounded-lg border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--accent)] transition-colors disabled:opacity-50"
                    >
                        <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
                    </button>
                </div>
            </div>

            {/* Scan Results Banner (Flight UI Style) */}
            {scanResult && (
                <div className="rounded-xl border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20 p-4">
                    <h3 className="text-sm font-semibold text-[var(--foreground)] flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-green-500" />
                        Scan Complete
                    </h3>
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        Scanned {scanResult.emails_scanned} emails — Found {scanResult.tasks_found} tasks and {scanResult.payments_found} payments.
                        {scanResult.skipped > 0 && ` ${scanResult.skipped} emails were already up to date.`}
                    </p>
                </div>
            )}

            {/* Summary Row */}
            {summary && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                        { label: "Active Tasks", value: summary.active_tasks, icon: ListTodo, color: "text-blue-500", bg: "bg-blue-50 dark:bg-blue-900/20" },
                        { label: "Pending Payments", value: summary.pending_payments, icon: DollarSign, color: "text-orange-500", bg: "bg-orange-50 dark:bg-orange-900/20" },
                        { label: "Overdue", value: summary.overdue_payments, icon: AlertTriangle, color: "text-red-500", bg: "bg-red-50 dark:bg-red-900/20" },
                        { label: "Completed", value: summary.completed_tasks, icon: CheckCircle2, color: "text-green-500", bg: "bg-green-50 dark:bg-green-900/20" },
                    ].map((stat, i) => (
                        <div key={i} className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 shadow-sm flex items-center gap-4">
                            <div className={cn("h-10 w-10 rounded-lg flex items-center justify-center", stat.bg)}>
                                <stat.icon className={cn("h-5 w-5", stat.color)} />
                            </div>
                            <div>
                                <p className="text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-tight">{stat.label}</p>
                                <p className="text-xl font-bold text-[var(--foreground)]">{stat.value}</p>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* View Toggle + Filter Tabs (Flight UI Style) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex bg-[var(--accent)] p-1 rounded-xl w-fit">
                    <button
                        onClick={() => { setView("tasks"); setActiveTab("all"); setSelectedId(null); setSelectedItem(null); }}
                        className={cn(
                            "px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2",
                            view === "tasks" ? "bg-[var(--background)] shadow-sm text-[var(--foreground)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                        )}
                    >
                        <ListTodo className="h-4 w-4" />
                        Tasks
                    </button>
                    <button
                        onClick={() => { setView("payments"); setActiveTab("all"); setSelectedId(null); setSelectedItem(null); }}
                        className={cn(
                            "px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2",
                            view === "payments" ? "bg-[var(--background)] shadow-sm text-[var(--foreground)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                        )}
                    >
                        <DollarSign className="h-4 w-4" />
                        Payments
                    </button>
                </div>

                <div className="flex gap-2 overflow-x-auto pb-1 sm:pb-0">
                    {tabs
                        .filter((t) => !(view === "payments" && t.key === "in_progress"))
                        .map((tab) => (
                            <button
                                key={tab.key}
                                onClick={() => setActiveTab(tab.key)}
                                className={cn(
                                    "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap",
                                    activeTab === tab.key ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "text-[var(--muted-foreground)] hover:bg-[var(--accent)]"
                                )}
                            >
                                {tab.label} ({tab.count})
                            </button>
                        ))}
                </div>
            </div>

            {/* Main Content Split View (Flight UI Style) */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 min-h-[500px]">
                {/* List Column */}
                <div className="lg:col-span-1 space-y-3">
                    {loading && activeList.length === 0 ? (
                        <div className="flex justify-center py-12">
                            <Loader2 className="h-8 w-8 animate-spin text-[var(--muted-foreground)]" />
                        </div>
                    ) : activeList.length === 0 ? (
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-12 text-center shadow-sm">
                            <ListTodo className="h-10 w-10 mx-auto text-[var(--muted-foreground)]" />
                            <p className="mt-3 text-sm text-[var(--muted-foreground)]">
                                No {view} found.
                            </p>
                        </div>
                    ) : (
                        activeList.map((item) => {
                            const isTask = "priority" in item;
                            const status = item.status;
                            return (
                                <button
                                    key={item.id}
                                    onClick={() => handleSelectItem(item)}
                                    className={cn(
                                        "w-full rounded-xl border p-4 text-left transition-all shadow-sm group",
                                        selectedId === item.id
                                            ? "border-[var(--primary)] bg-[var(--accent)]"
                                            : "border-[var(--border)] bg-[var(--background)] hover:bg-[var(--accent)]"
                                    )}
                                >
                                    <div className="flex items-start justify-between">
                                        <div className="flex-1 min-w-0">
                                            <h3 className={cn(
                                                "font-medium truncate transition-colors",
                                                status === "completed" || status === "paid" ? "text-[var(--muted-foreground)] line-through" : "text-[var(--foreground)]"
                                            )}>
                                                {isTask ? (item as EmailTask).title : (item as EmailPayment).payment_to || "Payment"}
                                            </h3>
                                            <div className="mt-1 flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
                                                <CalendarDays className="h-3.5 w-3.5" />
                                                <span>{item.due_date ? new Date(item.due_date).toLocaleDateString() : "No due date"}</span>
                                            </div>
                                            <div className="mt-2 flex items-center gap-2">
                                                <span className={cn(
                                                    "inline-block rounded-full px-2 py-0.5 text-[10px] font-medium uppercase",
                                                    status === "completed" || status === "paid" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                                                        status === "overdue" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                                                            "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
                                                )}>
                                                    {status}
                                                </span>
                                                {!isTask && (item as EmailPayment).amount && (
                                                    <span className="text-xs font-bold text-[var(--foreground)]">
                                                        {(item as EmailPayment).currency} {(item as EmailPayment).amount?.toLocaleString()}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <ChevronRight className="h-5 w-5 flex-shrink-0 text-[var(--muted-foreground)] group-hover:translate-x-1 transition-transform" />
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>

                {/* Detail Column */}
                <div className="lg:col-span-2">
                    {selectedItem ? (
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] shadow-sm sticky top-6">
                            <div className="p-6 space-y-6">
                                {/* Header */}
                                <div className="flex items-start justify-between">
                                    <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                            {view === "tasks" ? <ListTodo className="h-5 w-5 text-blue-500" /> : <DollarSign className="h-5 w-5 text-orange-500" />}
                                            <span className="text-xs font-medium text-[var(--muted-foreground)] uppercase tracking-wider">
                                                {view === "tasks" ? (selectedItem as EmailTask).category : "Payment Details"}
                                            </span>
                                        </div>
                                        <h2 className="text-xl font-bold text-[var(--foreground)]">
                                            {view === "tasks" ? (selectedItem as EmailTask).title : (selectedItem as EmailPayment).payment_to}
                                        </h2>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <select
                                            value={selectedItem.status}
                                            onChange={(e) => view === "tasks" ? handleUpdateTaskStatus(selectedItem.id, e.target.value) : handleUpdatePaymentStatus(selectedItem.id, e.target.value)}
                                            className="appearance-none rounded-lg border border-[var(--border)] bg-[var(--background)] pl-3 pr-8 py-1.5 text-xs font-medium text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
                                        >
                                            {view === "tasks" ? (
                                                <>
                                                    <option value="pending">Pending</option>
                                                    <option value="in_progress">In Progress</option>
                                                    <option value="completed">Completed</option>
                                                </>
                                            ) : (
                                                <>
                                                    <option value="pending">Pending</option>
                                                    <option value="paid">Paid</option>
                                                    <option value="overdue">Overdue</option>
                                                </>
                                            )}
                                        </select>
                                    </div>
                                </div>

                                {/* Main Info Grid */}
                                <div className="grid grid-cols-2 gap-6 py-4 border-y border-[var(--border)]">
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-medium text-[var(--muted-foreground)] uppercase">Due Date</p>
                                        <div className="flex items-center gap-2 text-sm font-medium text-[var(--foreground)]">
                                            <Clock className={cn("h-4 w-4", getDueUrgency(selectedItem.due_date))} />
                                            {selectedItem.due_date ? new Date(selectedItem.due_date).toLocaleDateString(undefined, { dateStyle: 'long' }) : 'No Deadline'}
                                            <span className={cn("text-xs font-normal", getDueUrgency(selectedItem.due_date))}>
                                                ({getDaysUntil(selectedItem.due_date)})
                                            </span>
                                        </div>
                                    </div>
                                    {view === "payments" && (
                                        <div className="space-y-1">
                                            <p className="text-[10px] font-medium text-[var(--muted-foreground)] uppercase">Amount Due</p>
                                            <p className="text-lg font-bold text-[var(--foreground)]">
                                                {(selectedItem as EmailPayment).currency} {(selectedItem as EmailPayment).amount?.toLocaleString()}
                                            </p>
                                        </div>
                                    )}
                                    {view === "tasks" && (
                                        <div className="space-y-1">
                                            <p className="text-[10px] font-medium text-[var(--muted-foreground)] uppercase">Priority</p>
                                            <div className="flex items-center gap-2">
                                                <span className={cn(
                                                    "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                                                    PRIORITY_STYLES[(selectedItem as EmailTask).priority]
                                                )}>
                                                    {(selectedItem as EmailTask).priority}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Description */}
                                <div className="space-y-2">
                                    <h4 className="text-sm font-semibold text-[var(--foreground)]">Information</h4>
                                    <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">
                                        {selectedItem.description || "No additional information extracted."}
                                    </p>
                                </div>

                                {/* Email Context */}
                                <div className="rounded-xl bg-[var(--accent)] p-4 space-y-3">
                                    <h4 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider flex items-center gap-2">
                                        <Mail className="h-3.5 w-3.5" />
                                        Source Email
                                    </h4>
                                    <div className="space-y-1">
                                        <p className="text-sm font-medium text-[var(--foreground)]">{selectedItem.email_from}</p>
                                        <p className="text-xs text-[var(--muted-foreground)] italic">&quot;{selectedItem.email_subject}&quot;</p>
                                    </div>
                                    <button
                                        onClick={() => router.push(`/dashboard/email?provider=google&query=from:${selectedItem.email_from}`)}
                                        className="text-xs text-[var(--primary)] font-medium hover:underline flex items-center gap-1"
                                    >
                                        View in Inbox
                                        <ChevronRight className="h-3 w-3" />
                                    </button>
                                </div>

                                {view === "payments" && (selectedItem as EmailPayment).is_critical_document && (
                                    <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 dark:border-red-900/30 dark:bg-red-900/10 p-4">
                                        <AlertTriangle className="h-5 w-5 text-red-500 mt-0.5" />
                                        <div>
                                            <h4 className="text-sm font-bold text-red-700 dark:text-red-400">Critical Document Action</h4>
                                            <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                                                {(selectedItem as EmailPayment).critical_document_details}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-12 text-center shadow-sm min-h-[400px] flex flex-col items-center justify-center">
                            <div className="h-16 w-16 rounded-full bg-[var(--accent)] flex items-center justify-center mb-4">
                                <ListTodo className="h-8 w-8 text-[var(--muted-foreground)]" />
                            </div>
                            <h2 className="text-lg font-semibold text-[var(--foreground)]">Select an item</h2>
                            <p className="mt-2 text-sm text-[var(--muted-foreground)] max-w-xs">
                                Choose a task or payment from the list to see full details and mark as completed.
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}



