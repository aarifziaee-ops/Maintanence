
export enum PaymentStatus {
  PAID = 'PAID',
  UNPAID = 'UNPAID',
}

export interface Flat {
  id: string;
  flatNumber: string;
  ownerName: string; 
  status: PaymentStatus;
  mobile?: string;
  email?: string;
  
  // Extended Master Fields
  isRented?: boolean;
  tenantName?: string;
  tenantMobile?: string;
  
  vehicle2WCount?: number;
  vehicle4WCount?: number;
  vehicle2WNumbers?: string; // Comma separated
  vehicle4WNumbers?: string; // Comma separated
  parkingStickerNo?: string; // Legacy field kept intact
  parking2WActive?: boolean;
  parking2WStickerNo?: string;
  parking2WStartMonth?: string; // YYYY-MM e.g. '2027-01'
  parking2WEndMonth?: string;   // Optional YYYY-MM last active month (inclusive)
  parking4WStickerNo?: string;  // Data only for now
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  month: string; // YYYY-MM (>= '2027-01')
  flatId: string;
  flatNumber: string;
  ownerName: string;
  isRented?: boolean;
  maintenanceAmount: number;
  parking2WAmount: number;
  totalAmount: number;
  paidAmount: number;
  status: 'UNPAID' | 'PARTIAL' | 'PAID';
  issueDate: string; // YYYY-MM-01
  dueDate: string;   // YYYY-MM-10
  notes?: string;
  timestamp: number;
}

export interface BillingSettings {
  parking2WRate: number;
  parking2WEffectiveMonth: string; // e.g. '2027-01'
  invoiceStartMonth: string;       // e.g. '2027-01'
  lastInvoiceSeq?: number;
  lockBeforeDate?: string;         // Optional YYYY-MM-DD freeze date
}

export interface Transaction {
  id: string; // for tx
  receiptNo: number;
  date: string; // ISO String
  timestamp: number;
  flatId: string;
  flatNumber: string;
  ownerName: string;
  amount: number;
  mobile: string;
  paymentMode?: 'CASH' | 'BANK';
  remarks?: string;
  maintenanceAmount?: number;
  parkingAmount?: number;
  invoiceIds?: string;
  breakdownText?: string;
}

export interface Vendor {
  id: string;
  name: string;
  mobile?: string;
  email?: string;
  contactPerson?: string;
  category: string; // e.g., 'Security', 'Cleaning', 'Plumbing'
  paymentType: 'MONTHLY' | 'PER_WORK';
  defaultAmount: number;
  openingBalance: number; // Amount owed to vendor at the start
  createdAt: string;
}

export interface FinancialRecord {
  id: string;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'VENDOR_BILL';
  paymentMode: 'CASH' | 'BANK';
  amount: number;
  date: string; // ISO String YYYY-MM-DD
  category: string;
  description: string;
  timestamp: number;
  vendorId?: string; // Link to Vendor
}

export interface HallBooking {
  id: string;
  flatId: string;
  flatNumber: string;
  ownerName: string;
  mobile: string;
  hallType: 'BIG' | 'SMALL';
  bookingDate: string; // YYYY-MM-DD
  amount: number;
  timestamp: number;
}

export interface AppState {
  flats: Flat[];
  transactions: Transaction[];
  financialRecords: FinancialRecord[];
  hallBookings: HallBooking[];
  vendors: Vendor[];
  invoices?: Invoice[];
  billingSettings?: BillingSettings;
  lastReceiptNo: number;
  lastUpdated?: number;
  theme?: 'LIGHT' | 'DARK';
  aiInsight?: {
    text: string;
    timestamp: number;
  };
  outstandingBalances?: { id: number, flatId: string, month: string, amount: number }[];
}

export type UserRole = 'ADMIN' | 'MANAGER' | 'AUDITOR' | 'SECURITY';

export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  designation?: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface ActivityLogEntry {
  id: number;
  timestamp: number;
  date: string;
  userId: string;
  username: string;
  userFullName: string;
  userRole: UserRole | string;
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
}

export type ViewState = 'DASHBOARD' | 'PAYMENT' | 'FLATS' | 'ACCOUNTS' | 'REPORTS' | 'UNPAID_LIST' | 'SETTINGS' | 'HALL_BOOKING' | 'VENDORS' | 'SECURITY_PARKING';

