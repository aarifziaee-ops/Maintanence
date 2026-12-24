import express from 'express';
import 'dotenv/config';
import path from 'path';
import { db } from './src/db/index.ts';
import { flats, transactions, financialRecords, hallBookings, vendors, appStateMetadata, outstandingBalances, invoices } from './src/db/schema.ts';
import fs from 'fs';
import { eq, inArray } from 'drizzle-orm';

const app = express();
app.use(express.json({ limit: '50mb' }));

async function ensureTablesIfMissing() {
  const { getDb } = await import('./src/db/index.ts');
  const dbInstance = getDb();
  const pool = dbInstance?.$client;
  if (!pool || typeof pool.query !== 'function') return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS flats (
      id TEXT PRIMARY KEY,
      flat_number TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      status TEXT NOT NULL,
      mobile TEXT,
      email TEXT,
      is_rented BOOLEAN,
      tenant_name TEXT,
      tenant_mobile TEXT,
      vehicle_2w_count INTEGER,
      vehicle_4w_count INTEGER,
      vehicle_2w_numbers TEXT,
      vehicle_4w_numbers TEXT,
      parking_sticker_no TEXT,
      parking_2w_active BOOLEAN DEFAULT false,
      parking_2w_sticker_no TEXT,
      parking_2w_start_month TEXT,
      parking_2w_end_month TEXT,
      parking_4w_sticker_no TEXT
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id SERIAL PRIMARY KEY,
      receipt_no INTEGER NOT NULL,
      date TEXT NOT NULL,
      timestamp REAL NOT NULL,
      flat_id TEXT NOT NULL,
      flat_number TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      amount REAL NOT NULL,
      mobile TEXT,
      payment_mode TEXT,
      remarks TEXT,
      maintenance_amount REAL,
      parking_amount REAL,
      invoice_ids TEXT,
      breakdown_text TEXT
    );
    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_no TEXT NOT NULL,
      month TEXT NOT NULL,
      flat_id TEXT NOT NULL,
      flat_number TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      is_rented BOOLEAN DEFAULT false,
      maintenance_amount REAL NOT NULL,
      parking_2w_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      notes TEXT,
      timestamp REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vendors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mobile TEXT,
      email TEXT,
      contact_person TEXT,
      category TEXT NOT NULL,
      payment_type TEXT NOT NULL,
      default_amount REAL NOT NULL,
      opening_balance REAL NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS financial_records (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      payment_mode TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      timestamp REAL NOT NULL,
      vendor_id TEXT
    );
    CREATE TABLE IF NOT EXISTS hall_bookings (
      id TEXT PRIMARY KEY,
      flat_id TEXT NOT NULL,
      flat_number TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      hall_type TEXT NOT NULL,
      booking_date TEXT NOT NULL,
      amount REAL NOT NULL,
      timestamp REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS outstanding_balances (
      id SERIAL PRIMARY KEY,
      flat_id TEXT NOT NULL,
      month TEXT NOT NULL,
      amount REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_state_metadata (
      id INTEGER PRIMARY KEY DEFAULT 1,
      last_receipt_no INTEGER NOT NULL DEFAULT 0,
      last_updated REAL,
      parking_2w_rate REAL NOT NULL DEFAULT 100,
      parking_2w_effective_month TEXT NOT NULL DEFAULT '2027-01',
      invoice_start_month TEXT NOT NULL DEFAULT '2027-01',
      last_invoice_seq INTEGER NOT NULL DEFAULT 0
    );
  `);
}

async function fetchFullState() {
  const allFlats = await db.select().from(flats);
  allFlats.sort((a: any, b: any) => a.flatNumber.localeCompare(b.flatNumber));
  const allTransactions = await db.select().from(transactions);
  allTransactions.sort((a: any, b: any) => b.receiptNo - a.receiptNo);
  const allFinancialRecords = await db.select().from(financialRecords);
  const allHallBookings = await db.select().from(hallBookings);
  const allVendors = await db.select().from(vendors);
  const allOutstanding = await db.select().from(outstandingBalances);
  const allInvoices = await db.select().from(invoices);
  allInvoices.sort((a: any, b: any) => b.month.localeCompare(a.month) || a.flatNumber.localeCompare(b.flatNumber));
  const metadataResult = await db.select().from(appStateMetadata).limit(1);

  let lastReceiptNo = 0;
  let lastUpdated = Date.now();
  let billingSettings = {
    parking2WRate: 100,
    parking2WEffectiveMonth: '2027-01',
    invoiceStartMonth: '2027-01',
    lastInvoiceSeq: 0,
  };

  if (metadataResult.length > 0) {
    lastReceiptNo = metadataResult[0].lastReceiptNo;
    lastUpdated = metadataResult[0].lastUpdated || Date.now();
    billingSettings = {
      parking2WRate: Number(metadataResult[0].parking2WRate ?? 100),
      parking2WEffectiveMonth: metadataResult[0].parking2WEffectiveMonth || '2027-01',
      invoiceStartMonth: metadataResult[0].invoiceStartMonth || '2027-01',
      lastInvoiceSeq: Number(metadataResult[0].lastInvoiceSeq ?? 0),
    };
  }

  return {
    flats: allFlats,
    transactions: allTransactions,
    financialRecords: allFinancialRecords,
    hallBookings: allHallBookings,
    vendors: allVendors,
    invoices: allInvoices,
    billingSettings,
    outstandingBalances: allOutstanding,
    lastReceiptNo,
    lastUpdated,
    theme: 'DARK',
  };
}

app.get('/api/health', async (_req, res) => {
  try {
    await db.select().from(appStateMetadata).limit(1);
    res.json({ ok: true, db: 'connected' });
  } catch (error: any) {
    res.status(500).json({ ok: false, error: error?.message || 'Database error', code: error?.code });
  }
});

// Helper to fetch all state
app.get('/api/state', async (req, res) => {
  try {
    const statePayload = await fetchFullState();
    res.json(statePayload);
  } catch (error: any) {
    const errCode = error?.code || error?.cause?.code;
    if (errCode === '42P01') {
      try {
        await ensureTablesIfMissing();
        const statePayload = await fetchFullState();
        return res.json(statePayload);
      } catch (initErr: any) {
        console.error('Error initializing missing tables:', initErr);
        return res.status(500).json({
          error: initErr?.message || 'Database tables are not initialized yet.',
          code: initErr?.code || errCode,
        });
      }
    }
    console.error('Error fetching state:', error);
    res.status(500).json({
      error: error?.message || 'Failed to fetch state',
      code: errCode || 'UNKNOWN',
    });
  }
});

// Endpoint for outstanding balances
app.get('/api/outstanding-balances/:flatId', async (req, res) => {
    try {
        const { flatId } = req.params;
        const balances = await db.select().from(outstandingBalances).where(eq(outstandingBalances.flatId, flatId));
        balances.sort((a: any, b: any) => a.month.localeCompare(b.month));
        res.json(balances);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch outstanding balances' });
    }
});

app.post('/api/clear-outstanding', async (req, res) => {
    try {
        await db.delete(outstandingBalances).execute();
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to clear outstanding balances' });
    }
});

app.post('/api/delete-outstanding', async (req, res) => {
    try {
        const { ids } = req.body;
        if (Array.isArray(ids) && ids.length > 0) {
            await db.delete(outstandingBalances).where(inArray(outstandingBalances.id, ids));
        }
        res.json({ success: true });
    } catch (error) {
        console.error('Failed to delete outstanding balances:', error);
        res.status(500).json({ error: 'Failed to delete outstanding balances' });
    }
});

app.post('/api/outstanding-balances', async (req, res) => {
    try {
        const { balances } = req.body;
        if (Array.isArray(balances) && balances.length > 0) {
            await db.transaction(async (tx: any) => {
                for (const b of balances) {
                    await tx.insert(outstandingBalances).values(b);
                }
            });
        }
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to save outstanding balances' });
    }
});

app.post('/api/log-error', (req, res) => {
  console.log("CLIENT ERROR:", req.body);
  res.send('ok');
});

// Database save serialization queue to avoid PostgreSQL transaction locking/deadlocks
let isSaving = false;
let pendingState: any = null;
let pendingResolvers: Array<{ resolve: (val: any) => void; reject: (err: any) => void }> = [];

async function performDbSave(state: any) {
  if (!state || !Array.isArray(state.flats) || state.flats.length === 0) {
    throw new Error('Invalid state: flats array is required');
  }

  await db.transaction(async (tx: any) => {
    // 1. Sync flats
    const existingFlats = await tx.select().from(flats);
    if (existingFlats.length === 0 && state.flats && state.flats.length > 0) {
      await tx.insert(flats).values(state.flats);
    } else if (state.flats && state.flats.length > 0) {
      const existingFlatMap = new Map<string, any>(existingFlats.map((f: any) => [f.id, f]));
      const flatsToInsert: any[] = [];
      const flatsToUpdate: any[] = [];

      for (const f of state.flats) {
        const existing: any = existingFlatMap.get(f.id);
        if (!existing) {
          flatsToInsert.push(f);
        } else {
          if (
            existing.ownerName !== f.ownerName ||
            existing.status !== f.status ||
            (existing.mobile || '') !== (f.mobile || '') ||
            (existing.email || '') !== (f.email || '') ||
            Boolean(existing.isRented) !== Boolean(f.isRented) ||
            (existing.tenantName || '') !== (f.tenantName || '') ||
            (existing.tenantMobile || '') !== (f.tenantMobile || '') ||
            (existing.vehicle2WCount || 0) !== (f.vehicle2WCount || 0) ||
            (existing.vehicle4WCount || 0) !== (f.vehicle4WCount || 0) ||
            (existing.vehicle2WNumbers || '') !== (f.vehicle2WNumbers || '') ||
            (existing.vehicle4WNumbers || '') !== (f.vehicle4WNumbers || '') ||
            (existing.parkingStickerNo || '') !== (f.parkingStickerNo || '') ||
            Boolean(existing.parking2WActive) !== Boolean(f.parking2WActive) ||
            (existing.parking2WStickerNo || '') !== (f.parking2WStickerNo || '') ||
            (existing.parking2WStartMonth || '') !== (f.parking2WStartMonth || '') ||
            (existing.parking2WEndMonth || '') !== (f.parking2WEndMonth || '') ||
            (existing.parking4WStickerNo || '') !== (f.parking4WStickerNo || '')
          ) {
            flatsToUpdate.push({
              ...f,
              mobile: f.mobile || '',
              email: f.email || '',
              tenantName: f.tenantName || '',
              tenantMobile: f.tenantMobile || '',
              vehicle2WCount: Number(f.vehicle2WCount) || 0,
              vehicle4WCount: Number(f.vehicle4WCount) || 0,
              vehicle2WNumbers: f.vehicle2WNumbers || '',
              vehicle4WNumbers: f.vehicle4WNumbers || '',
              parkingStickerNo: f.parkingStickerNo || '',
              parking2WActive: Boolean(f.parking2WActive),
              parking2WStickerNo: f.parking2WStickerNo || '',
              parking2WStartMonth: f.parking2WStartMonth || '',
              parking2WEndMonth: f.parking2WEndMonth || '',
              parking4WStickerNo: f.parking4WStickerNo || '',
            });
          }
        }
      }

      if (flatsToInsert.length > 0) {
        await tx.insert(flats).values(flatsToInsert);
      }
      for (const f of flatsToUpdate) {
        await tx.update(flats).set(f).where(eq(flats.id, f.id));
      }
    }

    // 2. Sync transactions
    const existingTxs = await tx.select().from(transactions);
    const existingById = new Map<number, any>(existingTxs.map((t: any) => [t.id, t]));
    const existingByReceiptNo = new Map<number, any>(
      existingTxs.filter((t: any) => Number(t.receiptNo) > 0).map((t: any) => [Number(t.receiptNo), t])
    );

    const matchedExistingIds = new Set<number>();
    const txToInsert: any[] = [];
    const txToUpdate: any[] = [];

    for (const t of (state.transactions || [])) {
      const { id, ...rest } = t;
      const cleanT = {
        ...rest,
        amount: Number(rest.amount) || 0,
        timestamp: Number(rest.timestamp) || 0,
        receiptNo: Number(rest.receiptNo) || 0,
        maintenanceAmount: rest.maintenanceAmount !== undefined && rest.maintenanceAmount !== null ? Number(rest.maintenanceAmount) : null,
        parkingAmount: rest.parkingAmount !== undefined && rest.parkingAmount !== null ? Number(rest.parkingAmount) : null,
        invoiceIds: rest.invoiceIds ?? null,
        breakdownText: rest.breakdownText ?? null,
      };

      let existing: any = undefined;
      if (typeof id === 'number') {
        existing = existingById.get(id);
      } else if (cleanT.receiptNo > 0) {
        existing = existingByReceiptNo.get(cleanT.receiptNo);
      }

      if (!existing) {
        txToInsert.push(cleanT);
      } else {
        matchedExistingIds.add(existing.id);
        if (
          existing.receiptNo !== cleanT.receiptNo ||
          existing.amount !== cleanT.amount ||
          existing.date !== cleanT.date ||
          existing.ownerName !== cleanT.ownerName ||
          existing.paymentMode !== cleanT.paymentMode ||
          existing.remarks !== cleanT.remarks ||
          existing.flatId !== cleanT.flatId ||
          existing.flatNumber !== cleanT.flatNumber ||
          (existing.mobile || '') !== (cleanT.mobile || '') ||
          (existing.maintenanceAmount ?? null) !== (cleanT.maintenanceAmount ?? null) ||
          (existing.parkingAmount ?? null) !== (cleanT.parkingAmount ?? null) ||
          (existing.invoiceIds || '') !== (cleanT.invoiceIds || '') ||
          (existing.breakdownText || '') !== (cleanT.breakdownText || '')
        ) {
          txToUpdate.push({ dbId: existing.id, data: cleanT });
        }
      }
    }

    if (Array.isArray(state.transactions)) {
      const txToDeleteIds: number[] = [];
      for (const existing of existingTxs) {
        if (!matchedExistingIds.has(existing.id)) {
          txToDeleteIds.push(existing.id);
        }
      }
      if (txToDeleteIds.length > 0) {
        await tx.delete(transactions).where(inArray(transactions.id, txToDeleteIds));
      }
    }

    if (txToInsert.length > 0) {
      await tx.insert(transactions).values(txToInsert);
    }
    for (const item of txToUpdate) {
      await tx.update(transactions).set(item.data).where(eq(transactions.id, item.dbId));
    }

    // 3. Sync financialRecords
    const existingFRs = await tx.select().from(financialRecords);
    const existingFRMap = new Map<string, any>(existingFRs.map((r: any) => [r.id, r]));
    const newFRMap = new Map<string, any>((state.financialRecords || []).map((r: any) => [r.id, r]));

    const frToInsert: any[] = [];
    const frToUpdate: any[] = [];

    for (const r of (state.financialRecords || [])) {
      const cleanR = {
        ...r,
        amount: Number(r.amount) || 0,
        timestamp: Number(r.timestamp) || 0
      };
      const existing: any = existingFRMap.get(cleanR.id);
      if (!existing) {
        frToInsert.push(cleanR);
      } else {
        if (
          existing.amount !== cleanR.amount ||
          existing.date !== cleanR.date ||
          existing.type !== cleanR.type ||
          existing.category !== cleanR.category ||
          existing.description !== cleanR.description ||
          existing.paymentMode !== cleanR.paymentMode
        ) {
          frToUpdate.push(cleanR);
        }
      }
    }

    const frToDeleteIds: string[] = [];
    for (const existing of existingFRs) {
      if (!newFRMap.has(existing.id)) {
        frToDeleteIds.push(existing.id);
      }
    }

    if (frToInsert.length > 0) {
      await tx.insert(financialRecords).values(frToInsert);
    }
    for (const item of frToUpdate) {
      await tx.update(financialRecords).set(item).where(eq(financialRecords.id, item.id));
    }
    if (frToDeleteIds.length > 0) {
      await tx.delete(financialRecords).where(inArray(financialRecords.id, frToDeleteIds));
    }

    // 4. Sync hallBookings
    const existingHBs = await tx.select().from(hallBookings);
    const existingHBMap = new Map<string, any>(existingHBs.map((h: any) => [h.id, h]));
    const newHBMap = new Map<string, any>((state.hallBookings || []).map((h: any) => [h.id, h]));

    const hbToInsert: any[] = [];
    const hbToUpdate: any[] = [];
    for (const h of (state.hallBookings || [])) {
      const cleanH = {
        id: h.id,
        flatId: h.flatId,
        flatNumber: h.flatNumber,
        ownerName: h.ownerName || '',
        mobile: h.mobile || '',
        hallType: h.hallType || 'BIG',
        bookingDate: h.bookingDate,
        amount: Number(h.amount) || 0,
        timestamp: Number(h.timestamp) || 0
      };
      const existingHB = existingHBMap.get(cleanH.id);
      if (!existingHB) {
        hbToInsert.push(cleanH);
      } else if (
        existingHB.ownerName !== cleanH.ownerName ||
        (existingHB.mobile || '') !== cleanH.mobile ||
        existingHB.hallType !== cleanH.hallType ||
        existingHB.bookingDate !== cleanH.bookingDate ||
        existingHB.amount !== cleanH.amount ||
        existingHB.flatId !== cleanH.flatId ||
        existingHB.flatNumber !== cleanH.flatNumber
      ) {
        hbToUpdate.push(cleanH);
      }
    }
    const hbToDeleteIds: string[] = [];
    for (const existing of existingHBs) {
      if (!newHBMap.has(existing.id)) {
        hbToDeleteIds.push(existing.id);
      }
    }
    if (hbToInsert.length > 0) {
      await tx.insert(hallBookings).values(hbToInsert);
    }
    for (const hb of hbToUpdate) {
      await tx.update(hallBookings).set(hb).where(eq(hallBookings.id, hb.id));
    }
    if (hbToDeleteIds.length > 0) {
      await tx.delete(hallBookings).where(inArray(hallBookings.id, hbToDeleteIds));
    }

    // 5. Sync vendors
    const existingVendors = await tx.select().from(vendors);
    const existingVendorMap = new Map<string, any>(existingVendors.map((v: any) => [v.id, v]));
    const newVendorMap = new Map<string, any>((state.vendors || []).map((v: any) => [v.id, v]));

    const vToInsert: any[] = [];
    const vToUpdate: any[] = [];
    for (const v of (state.vendors || [])) {
      const cleanV = {
        id: v.id,
        name: v.name || '',
        mobile: v.mobile || '',
        email: v.email || '',
        contactPerson: v.contactPerson || '',
        category: v.category || 'General',
        paymentType: v.paymentType || 'MONTHLY',
        defaultAmount: Number(v.defaultAmount) || 0,
        openingBalance: Number(v.openingBalance) || 0,
        createdAt: v.createdAt || new Date().toISOString()
      };
      const existingV = existingVendorMap.get(cleanV.id);
      if (!existingV) {
        vToInsert.push(cleanV);
      } else if (
        existingV.name !== cleanV.name ||
        (existingV.mobile || '') !== cleanV.mobile ||
        (existingV.email || '') !== cleanV.email ||
        (existingV.contactPerson || '') !== cleanV.contactPerson ||
        existingV.category !== cleanV.category ||
        existingV.paymentType !== cleanV.paymentType ||
        existingV.defaultAmount !== cleanV.defaultAmount ||
        existingV.openingBalance !== cleanV.openingBalance
      ) {
        vToUpdate.push(cleanV);
      }
    }
    const vToDeleteIds: string[] = [];
    for (const existing of existingVendors) {
      if (!newVendorMap.has(existing.id)) {
        vToDeleteIds.push(existing.id);
      }
    }
    if (vToInsert.length > 0) {
      await tx.insert(vendors).values(vToInsert);
    }
    for (const v of vToUpdate) {
      await tx.update(vendors).set(v).where(eq(vendors.id, v.id));
    }
    if (vToDeleteIds.length > 0) {
      await tx.delete(vendors).where(inArray(vendors.id, vToDeleteIds));
    }

    // 5b. Sync invoices
    if (Array.isArray(state.invoices)) {
      const existingInvs = await tx.select().from(invoices);
      const existingInvMap = new Map<string, any>(existingInvs.map((inv: any) => [inv.id, inv]));
      const newInvMap = new Map<string, any>(state.invoices.map((inv: any) => [inv.id, inv]));

      const invToInsert: any[] = [];
      const invToUpdate: any[] = [];
      for (const inv of state.invoices) {
        const cleanInv = {
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          month: inv.month,
          flatId: inv.flatId,
          flatNumber: inv.flatNumber,
          ownerName: inv.ownerName || '',
          isRented: Boolean(inv.isRented),
          maintenanceAmount: Number(inv.maintenanceAmount) || 0,
          parking2WAmount: Number(inv.parking2WAmount) || 0,
          totalAmount: Number(inv.totalAmount) || 0,
          paidAmount: Number(inv.paidAmount) || 0,
          status: inv.status || 'UNPAID',
          issueDate: inv.issueDate,
          dueDate: inv.dueDate,
          notes: inv.notes || '',
          timestamp: Number(inv.timestamp) || Date.now(),
        };
        const existingInv = existingInvMap.get(cleanInv.id);
        if (!existingInv) {
          invToInsert.push(cleanInv);
        } else if (
          existingInv.invoiceNo !== cleanInv.invoiceNo ||
          existingInv.ownerName !== cleanInv.ownerName ||
          Boolean(existingInv.isRented) !== cleanInv.isRented ||
          existingInv.maintenanceAmount !== cleanInv.maintenanceAmount ||
          existingInv.parking2WAmount !== cleanInv.parking2WAmount ||
          existingInv.totalAmount !== cleanInv.totalAmount ||
          existingInv.paidAmount !== cleanInv.paidAmount ||
          existingInv.status !== cleanInv.status ||
          (existingInv.notes || '') !== cleanInv.notes
        ) {
          invToUpdate.push(cleanInv);
        }
      }

      const invToDeleteIds: string[] = [];
      for (const existingInv of existingInvs) {
        if (!newInvMap.has(existingInv.id)) {
          invToDeleteIds.push(existingInv.id);
        }
      }

      if (invToInsert.length > 0) {
        await tx.insert(invoices).values(invToInsert);
      }
      for (const inv of invToUpdate) {
        await tx.update(invoices).set(inv).where(eq(invoices.id, inv.id));
      }
      if (invToDeleteIds.length > 0) {
        await tx.delete(invoices).where(inArray(invoices.id, invToDeleteIds));
      }
    }

    // 6. Metadata & Billing Settings
    const existingMeta = await tx.select().from(appStateMetadata).limit(1);
    const metaPayload = {
      lastReceiptNo: state.lastReceiptNo || 0,
      lastUpdated: Date.now(),
      parking2WRate: Number(state.billingSettings?.parking2WRate ?? existingMeta[0]?.parking2WRate ?? 100),
      parking2WEffectiveMonth: state.billingSettings?.parking2WEffectiveMonth || existingMeta[0]?.parking2WEffectiveMonth || '2027-01',
      invoiceStartMonth: state.billingSettings?.invoiceStartMonth || existingMeta[0]?.invoiceStartMonth || '2027-01',
      lastInvoiceSeq: Number(state.billingSettings?.lastInvoiceSeq ?? existingMeta[0]?.lastInvoiceSeq ?? 0),
    };
    if (existingMeta.length === 0) {
      await tx.insert(appStateMetadata).values([{
        id: 1,
        ...metaPayload
      }]);
    } else {
      await tx.update(appStateMetadata).set(metaPayload).where(eq(appStateMetadata.id, 1));
    }
  });
}

async function processPendingSave() {
  if (isSaving || !pendingState) return;

  isSaving = true;
  const stateToSave = pendingState;
  const currentResolvers = [...pendingResolvers];
  pendingState = null;
  pendingResolvers = [];

  try {
    await performDbSave(stateToSave);
    for (const r of currentResolvers) {
      r.resolve({ success: true });
    }
  } catch (error) {
    console.error('Error in performDbSave:', error);
    for (const r of currentResolvers) {
      r.reject(error);
    }
  } finally {
    isSaving = false;
    if (pendingState) {
      processPendingSave();
    }
  }
}

app.post('/api/save', (req, res) => {
  const state = req.body;
  if (!state || !Array.isArray(state.flats) || state.flats.length === 0) {
    return res.status(400).json({ error: 'Invalid state payload: flats array required' });
  }

  pendingState = state;
  pendingResolvers.push({
    resolve: (val) => res.json(val),
    reject: (err) => res.status(500).json({ error: err?.message || 'Failed to save state' })
  });

  processPendingSave();
});

app.get('/api/restore-point', (_req, res) => {
  const backupPath = path.join(process.cwd(), 'backups', 'restore_point_db_pre_2027.json');
  if (!fs.existsSync(backupPath)) {
    return res.status(404).json({ error: 'Pre-2027 restore point file not found' });
  }
  res.setHeader('Content-Disposition', 'attachment; filename="restore_point_pre_parking_2027.json"');
  res.setHeader('Content-Type', 'application/json');
  res.sendFile(backupPath);
});

async function startServer() {
  const isBundledServer = Boolean(process.argv[1]?.endsWith('server.cjs') || process.argv[1]?.endsWith('server.js'));
  const isProduction = process.env.NODE_ENV === 'production' || (process.env.NODE_ENV !== 'development' && isBundledServer);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = isProduction && process.env.PORT ? Number(process.env.PORT) : 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT} (production=${isProduction})`);
  });
}

startServer();
