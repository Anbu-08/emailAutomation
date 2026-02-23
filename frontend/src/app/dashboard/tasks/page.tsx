"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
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

    const [tasks, setTasks] = useState<EmailTask[]>([]);
    const [payments, setPayments] = useState<EmailPayment[]>([]);
    const [summary, setSummary] = useState<IntelligenceSummary | null>(null);
    const [loading, setLoading] = useState(false);
    const [scanning, setScanning] = useState(false);
    const [scanResult, setScanResult] = useState<ScanResponse | null>(null);
    const [activeTab, setActiveTab] = useState<TabFilter>("all");
    const [view, setView] = useState<"tasks" | "payments">("tasks");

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
            await fetchData();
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
            await fetchData();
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

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-[var(--foreground)]">
                        Tasks & Payments
                    </h1>
                    <p className="mt-1 text-sm text-[var(--muted-foreground)]">
                        AI-extracted action items and payment obligations from your emails
                    </p>
                </div>
                <button
                    onClick={handleScan}
                    disabled={scanning}
                    className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:from-purple-700 hover:to-indigo-700 transition-all disabled:opacity-50 shadow-lg shadow-purple-500/25"
                >
                    {scanning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                        <Search className="h-4 w-4" />
                    )}
                    {scanning ? "Scanning Emails..." : "Scan Emails"}
                </button>
            </div>

            {/* Scan Result Banner */}
            {scanResult && (
                <div className="rounded-xl border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 p-4 text-sm">
                    <div className="flex items-center gap-2 text-green-700 dark:text-green-400 font-medium">
                        <CheckCircle2 className="h-4 w-4" />
                        Scan Complete
                    </div>
                    <p className="mt-1 text-green-600 dark:text-green-400">
                        Scanned {scanResult.emails_scanned} emails · Found{" "}
                        {scanResult.payments_found} payment{scanResult.payments_found !== 1 ? "s" : ""} and{" "}
                        {scanResult.tasks_found} task{scanResult.tasks_found !== 1 ? "s" : ""}
                        {scanResult.skipped > 0 && ` · ${scanResult.skipped} already scanned`}
                    </p>
                </div>
            )}

            {/* Summary Cards */}
            {summary && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 shadow-sm">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-900/20">
                                <ListTodo className="h-5 w-5 text-blue-500" />
                            </div>
                            <div>
                                <p className="text-xs text-[var(--muted-foreground)]">Active Tasks</p>
                                <p className="text-xl font-bold text-[var(--foreground)]">{summary.active_tasks}</p>
                            </div>
                        </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 shadow-sm">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-50 dark:bg-orange-900/20">
                                <DollarSign className="h-5 w-5 text-orange-500" />
                            </div>
                            <div>
                                <p className="text-xs text-[var(--muted-foreground)]">Pending Payments</p>
                                <p className="text-xl font-bold text-[var(--foreground)]">{summary.pending_payments}</p>
                            </div>
                        </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 shadow-sm">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-50 dark:bg-red-900/20">
                                <AlertTriangle className="h-5 w-5 text-red-500" />
                            </div>
                            <div>
                                <p className="text-xs text-[var(--muted-foreground)]">Overdue</p>
                                <p className="text-xl font-bold text-[var(--foreground)]">{summary.overdue_payments}</p>
                            </div>
                        </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 shadow-sm">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-50 dark:bg-green-900/20">
                                <CheckCircle2 className="h-5 w-5 text-green-500" />
                            </div>
                            <div>
                                <p className="text-xs text-[var(--muted-foreground)]">Completed</p>
                                <p className="text-xl font-bold text-[var(--foreground)]">{summary.completed_tasks}</p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* View Toggle + Filter Tabs */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                {/* View toggle */}
                <div className="flex rounded-lg border border-[var(--border)] overflow-hidden">
                    <button
                        onClick={() => { setView("tasks"); setActiveTab("all"); }}
                        className={cn(
                            "px-4 py-2 text-sm font-medium transition-colors flex items-center gap-2",
                            view === "tasks"
                                ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                                : "bg-[var(--background)] text-[var(--muted-foreground)] hover:bg-[var(--accent)]"
                        )}
                    >
                        <ListTodo className="h-4 w-4" />
                        Tasks
                    </button>
                    <button
                        onClick={() => { setView("payments"); setActiveTab("all"); }}
                        className={cn(
                            "px-4 py-2 text-sm font-medium transition-colors flex items-center gap-2",
                            view === "payments"
                                ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                                : "bg-[var(--background)] text-[var(--muted-foreground)] hover:bg-[var(--accent)]"
                        )}
                    >
                        <DollarSign className="h-4 w-4" />
                        Payments
                    </button>
                </div>

                {/* Filter tabs */}
                <div className="flex gap-1">
                    {tabs
                        .filter((t) => !(view === "payments" && t.key === "in_progress"))
                        .map((tab) => (
                            <button
                                key={tab.key}
                                onClick={() => setActiveTab(tab.key)}
                                className={cn(
                                    "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors",
                                    activeTab === tab.key
                                        ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                                        : "text-[var(--muted-foreground)] hover:bg-[var(--accent)]"
                                )}
                            >
                                {tab.label} ({tab.count})
                            </button>
                        ))}
                </div>
            </div>

            {/* Loading */}
            {loading && (
                <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-6 w-6 animate-spin text-[var(--muted-foreground)]" />
                </div>
            )}

            {/* Tasks View */}
            {!loading && view === "tasks" && (
                <div className="space-y-3">
                    {filteredTasks.length === 0 ? (
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-12 text-center shadow-sm">
                            <ListTodo className="h-12 w-12 mx-auto text-[var(--muted-foreground)]" />
                            <h3 className="mt-4 text-lg font-semibold text-[var(--foreground)]">
                                No Tasks Found
                            </h3>
                            <p className="mt-2 text-sm text-[var(--muted-foreground)] max-w-sm mx-auto">
                                Click &quot;Scan Emails&quot; to let AI extract tasks and deadlines from your inbox.
                            </p>
                        </div>
                    ) : (
                        filteredTasks.map((task) => {
                            const StatusIcon = STATUS_ICONS[task.status] || Circle;
                            return (
                                <div
                                    key={task.id}
                                    className={cn(
                                        "rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 shadow-sm transition-all hover:shadow-md",
                                        task.status === "completed" && "opacity-60"
                                    )}
                                >
                                    <div className="flex items-start gap-3">
                                        {/* Status toggle */}
                                        <button
                                            onClick={() => {
                                                const next =
                                                    task.status === "pending"
                                                        ? "in_progress"
                                                        : task.status === "in_progress"
                                                            ? "completed"
                                                            : "pending";
                                                handleUpdateTaskStatus(task.id, next);
                                            }}
                                            className="mt-0.5 flex-shrink-0"
                                            title={`Status: ${task.status}`}
                                        >
                                            <StatusIcon
                                                className={cn(
                                                    "h-5 w-5 transition-colors",
                                                    task.status === "completed"
                                                        ? "text-green-500"
                                                        : task.status === "in_progress"
                                                            ? "text-blue-500"
                                                            : "text-[var(--muted-foreground)] hover:text-blue-500"
                                                )}
                                            />
                                        </button>

                                        <div className="flex-1 min-w-0">
                                            {/* Title row */}
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h3
                                                    className={cn(
                                                        "text-sm font-semibold text-[var(--foreground)]",
                                                        task.status === "completed" && "line-through"
                                                    )}
                                                >
                                                    {task.title}
                                                </h3>
                                                <span
                                                    className={cn(
                                                        "text-[10px] px-2 py-0.5 rounded-full font-medium uppercase",
                                                        PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.normal
                                                    )}
                                                >
                                                    {task.priority}
                                                </span>
                                            </div>

                                            {/* Description */}
                                            {task.description && (
                                                <p className="mt-1 text-xs text-[var(--muted-foreground)] line-clamp-2">
                                                    {task.description}
                                                </p>
                                            )}

                                            {/* Meta row */}
                                            <div className="mt-2 flex items-center gap-4 text-xs text-[var(--muted-foreground)] flex-wrap">
                                                {task.due_date && (
                                                    <span className={cn("flex items-center gap-1", getDueUrgency(task.due_date))}>
                                                        <CalendarDays className="h-3 w-3" />
                                                        {new Date(task.due_date).toLocaleDateString([], {
                                                            month: "short",
                                                            day: "numeric",
                                                            year: "numeric",
                                                        })}
                                                        <span className="font-medium ml-1">
                                                            ({getDaysUntil(task.due_date)})
                                                        </span>
                                                    </span>
                                                )}
                                                <span className="flex items-center gap-1">
                                                    <Tag className="h-3 w-3" />
                                                    {CATEGORY_LABELS[task.category] || task.category}
                                                </span>
                                                <span className="flex items-center gap-1 truncate max-w-[200px]">
                                                    <Mail className="h-3 w-3" />
                                                    {task.email_from}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Status dropdown */}
                                        <div className="relative flex-shrink-0">
                                            <select
                                                value={task.status}
                                                onChange={(e) => handleUpdateTaskStatus(task.id, e.target.value)}
                                                className="appearance-none rounded-lg border border-[var(--border)] bg-[var(--background)] pl-2 pr-6 py-1 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
                                            >
                                                <option value="pending">Pending</option>
                                                <option value="in_progress">In Progress</option>
                                                <option value="completed">Completed</option>
                                            </select>
                                            <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--muted-foreground)] pointer-events-none" />
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            )}

            {/* Payments View */}
            {!loading && view === "payments" && (
                <div className="space-y-3">
                    {filteredPayments.length === 0 ? (
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-12 text-center shadow-sm">
                            <DollarSign className="h-12 w-12 mx-auto text-[var(--muted-foreground)]" />
                            <h3 className="mt-4 text-lg font-semibold text-[var(--foreground)]">
                                No Payments Found
                            </h3>
                            <p className="mt-2 text-sm text-[var(--muted-foreground)] max-w-sm mx-auto">
                                Click &quot;Scan Emails&quot; to detect payment obligations and due dates.
                            </p>
                        </div>
                    ) : (
                        filteredPayments.map((payment) => (
                            <div
                                key={payment.id}
                                className={cn(
                                    "rounded-xl border bg-[var(--background)] p-4 shadow-sm transition-all hover:shadow-md",
                                    payment.status === "overdue"
                                        ? "border-red-300 dark:border-red-800"
                                        : payment.status === "paid"
                                            ? "border-green-300 dark:border-green-800 opacity-60"
                                            : "border-[var(--border)]"
                                )}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex-1 min-w-0">
                                        {/* Header */}
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <DollarSign
                                                className={cn(
                                                    "h-4 w-4 flex-shrink-0",
                                                    payment.status === "overdue"
                                                        ? "text-red-500"
                                                        : payment.status === "paid"
                                                            ? "text-green-500"
                                                            : "text-orange-500"
                                                )}
                                            />
                                            <h3 className="text-sm font-semibold text-[var(--foreground)]">
                                                {payment.payment_to || "Payment"}
                                            </h3>
                                            {payment.is_critical_document && (
                                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 font-medium uppercase">
                                                    Critical Document
                                                </span>
                                            )}
                                            <span
                                                className={cn(
                                                    "text-[10px] px-2 py-0.5 rounded-full font-medium uppercase",
                                                    payment.status === "overdue"
                                                        ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                                                        : payment.status === "paid"
                                                            ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                                                            : "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400"
                                                )}
                                            >
                                                {payment.status}
                                            </span>
                                        </div>

                                        {/* Amount */}
                                        {payment.amount !== null && (
                                            <p className="mt-1 text-lg font-bold text-[var(--foreground)]">
                                                {payment.currency} {payment.amount.toLocaleString()}
                                            </p>
                                        )}

                                        {/* Description */}
                                        {payment.description && (
                                            <p className="mt-1 text-xs text-[var(--muted-foreground)] line-clamp-2">
                                                {payment.description}
                                            </p>
                                        )}

                                        {/* Meta */}
                                        <div className="mt-2 flex items-center gap-4 text-xs text-[var(--muted-foreground)] flex-wrap">
                                            {payment.due_date && (
                                                <span className={cn("flex items-center gap-1", getDueUrgency(payment.due_date))}>
                                                    <CalendarDays className="h-3 w-3" />
                                                    Due:{" "}
                                                    {new Date(payment.due_date).toLocaleDateString([], {
                                                        month: "short",
                                                        day: "numeric",
                                                        year: "numeric",
                                                    })}
                                                    <span className="font-medium ml-1">
                                                        ({getDaysUntil(payment.due_date)})
                                                    </span>
                                                </span>
                                            )}
                                            <span className="flex items-center gap-1 truncate max-w-[200px]">
                                                <Mail className="h-3 w-3" />
                                                {payment.email_from}
                                            </span>
                                        </div>

                                        {/* Critical document details */}
                                        {payment.is_critical_document && payment.critical_document_details && (
                                            <div className="mt-2 rounded-lg bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-400">
                                                <strong>Critical:</strong> {payment.critical_document_details}
                                            </div>
                                        )}
                                    </div>

                                    {/* Status dropdown */}
                                    <div className="relative flex-shrink-0">
                                        <select
                                            value={payment.status}
                                            onChange={(e) => handleUpdatePaymentStatus(payment.id, e.target.value)}
                                            className="appearance-none rounded-lg border border-[var(--border)] bg-[var(--background)] pl-2 pr-6 py-1 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
                                        >
                                            <option value="pending">Pending</option>
                                            <option value="paid">Paid</option>
                                            <option value="overdue">Overdue</option>
                                        </select>
                                        <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--muted-foreground)] pointer-events-none" />
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            )}
        </div>
    );
}
