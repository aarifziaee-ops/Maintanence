import { boolean, integer, pgTable, serial, text, timestamp, real } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const flats = pgTable('flats', {
  id: text('id').primaryKey(),
  flatNumber: text('flat_number').notNull(),
  ownerName: text('owner_name').notNull(),
  status: text('status').notNull(), // PAID or UNPAID
  mobile: text('mobile'),
  email: text('email'),
  isRented: boolean('is_rented'),
  tenantName: text('tenant_name'),
  tenantMobile: text('tenant_mobile'),
  vehicle2WCount: integer('vehicle_2w_count'),
  vehicle4WCount: integer('vehicle_4w_count'),
  vehicle2WNumbers: text('vehicle_2w_numbers'),
  vehicle4WNumbers: text('vehicle_4w_numbers'),
  parkingStickerNo: text('parking_sticker_no'),
  parking2WActive: boolean('parking_2w_active').default(false),
  parking2WStickerNo: text('parking_2w_sticker_no'),
  parking2WStartMonth: text('parking_2w_start_month'),
  parking2WEndMonth: text('parking_2w_end_month'),
  parking4WStickerNo: text('parking_4w_sticker_no'),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(), // Not used natively in the app, but good for DB
  receiptNo: integer('receipt_no').notNull(),
  date: text('date').notNull(), // YYYY-MM-DD
  timestamp: real('timestamp').notNull(),
  flatId: text('flat_id').notNull(),
  flatNumber: text('flat_number').notNull(),
  ownerName: text('owner_name').notNull(),
  amount: real('amount').notNull(),
  mobile: text('mobile'),
  paymentMode: text('payment_mode'),
  remarks: text('remarks'),
  maintenanceAmount: real('maintenance_amount'),
  parkingAmount: real('parking_amount'),
  invoiceIds: text('invoice_ids'),
  breakdownText: text('breakdown_text'),
});

export const invoices = pgTable('invoices', {
  id: text('id').primaryKey(),
  invoiceNo: text('invoice_no').notNull(),
  month: text('month').notNull(), // YYYY-MM
  flatId: text('flat_id').notNull(),
  flatNumber: text('flat_number').notNull(),
  ownerName: text('owner_name').notNull(),
  isRented: boolean('is_rented').default(false),
  maintenanceAmount: real('maintenance_amount').notNull(),
  parking2WAmount: real('parking_2w_amount').notNull().default(0),
  totalAmount: real('total_amount').notNull(),
  paidAmount: real('paid_amount').notNull().default(0),
  status: text('status').notNull(), // UNPAID, PARTIAL, PAID
  issueDate: text('issue_date').notNull(),
  dueDate: text('due_date').notNull(),
  notes: text('notes'),
  timestamp: real('timestamp').notNull(),
});

export const vendors = pgTable('vendors', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  mobile: text('mobile'),
  email: text('email'),
  contactPerson: text('contact_person'),
  category: text('category').notNull(),
  paymentType: text('payment_type').notNull(),
  defaultAmount: real('default_amount').notNull(),
  openingBalance: real('opening_balance').notNull(),
  createdAt: text('created_at').notNull(),
});

export const financialRecords = pgTable('financial_records', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  paymentMode: text('payment_mode').notNull(),
  amount: real('amount').notNull(),
  date: text('date').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  timestamp: real('timestamp').notNull(),
  vendorId: text('vendor_id'),
});

export const hallBookings = pgTable('hall_bookings', {
  id: text('id').primaryKey(),
  flatId: text('flat_id').notNull(),
  flatNumber: text('flat_number').notNull(),
  ownerName: text('owner_name').notNull(),
  mobile: text('mobile').notNull(),
  hallType: text('hall_type').notNull(),
  bookingDate: text('booking_date').notNull(),
  amount: real('amount').notNull(),
  timestamp: real('timestamp').notNull(),
});

export const outstandingBalances = pgTable('outstanding_balances', {
  id: serial('id').primaryKey(),
  flatId: text('flat_id').notNull(),
  month: text('month').notNull(), // YYYY-MM format
  amount: real('amount').notNull(),
});

export const appStateMetadata = pgTable('app_state_metadata', {
  id: integer('id').primaryKey().default(1),
  lastReceiptNo: integer('last_receipt_no').notNull().default(0),
  lastUpdated: real('last_updated'),
  parking2WRate: real('parking_2w_rate').notNull().default(100),
  parking2WEffectiveMonth: text('parking_2w_effective_month').notNull().default('2027-01'),
  invoiceStartMonth: text('invoice_start_month').notNull().default('2027-01'),
  lastInvoiceSeq: integer('last_invoice_seq').notNull().default(0),
  lockBeforeDate: text('lock_before_date').notNull().default(''),
});

export const appUsers = pgTable('app_users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  fullName: text('full_name').notNull(),
  designation: text('designation').default(''),
  role: text('role').notNull(), // ADMIN | MANAGER | AUDITOR | SECURITY
  passwordHash: text('password_hash').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: text('created_at').notNull(),
  lastLoginAt: text('last_login_at'),
});

export const appSessions = pgTable('app_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id').notNull(),
  createdAt: real('created_at').notNull(),
  expiresAt: real('expires_at').notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  timestamp: real('timestamp').notNull(),
  date: text('date').notNull(),
  userId: text('user_id').notNull(),
  username: text('username').notNull(),
  userFullName: text('user_full_name').notNull(),
  userRole: text('user_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').default(''),
  summary: text('summary').notNull(),
});

