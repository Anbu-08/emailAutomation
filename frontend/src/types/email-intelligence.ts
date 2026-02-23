export interface EmailPayment {
  id: string;
  email_id: string;
  email_provider: string;
  email_subject: string;
  email_from: string;
  amount: number | null;
  currency: string;
  due_date: string | null;
  payment_to: string;
  description: string;
  status: "pending" | "paid" | "overdue";
  is_critical_document: boolean;
  critical_document_details: string;
  created_at: string;
  updated_at: string;
}

export interface EmailTask {
  id: string;
  email_id: string;
  email_provider: string;
  email_subject: string;
  email_from: string;
  title: string;
  description: string;
  due_date: string | null;
  priority: "urgent" | "high" | "normal" | "low";
  status: "pending" | "in_progress" | "completed";
  category: string;
  created_at: string;
  updated_at: string;
}

export interface IntelligenceSummary {
  pending_payments: number;
  overdue_payments: number;
  pending_tasks: number;
  in_progress_tasks: number;
  completed_tasks: number;
  active_tasks: number;
  upcoming_dues_this_week: number;
}

export interface ScanResponse {
  payments_found: number;
  tasks_found: number;
  emails_scanned: number;
  skipped: number;
}

export interface PaymentCalendarItem {
  id: string;
  type: "payment_due";
  title: string;
  description: string;
  date: string | null;
  start: string | null;
  end: string | null;
  amount: number | null;
  currency: string;
  payment_to: string;
  status: string;
  is_all_day: boolean;
  provider: "email_intelligence";
  email_subject: string;
  email_from: string;
  is_critical: boolean;
}
