import express from 'express';
import 'dotenv/config';
import path from 'path';
import { db } from './src/db/index.ts';
import { flats, transactions, financialRecords, hallBookings, vendors, appStateMetadata, outstandingBalances } from './src/db/schema.ts';
import { eq, inArray } from 'drizzle-orm';

const app = express();
app.use(express.json({ limit: '50mb' }));

// Helper to fetch all state
app.get('/api/state', async (req, res) => {
  try {
    const allFlats = await db.select().from(flats);
    allFlats.sort((a: any, b: any) => a.flatNumber.localeCompare(b.flatNumber));
    const allTransactions = await db.select().from(transactions);
    allTransactions.sort((a: any, b: any) => b.receiptNo - a.receiptNo);
    const allFinancialRecords = await db.select().from(financialRecords);
    const allHallBookings = await db.select().from(hallBookings);
    const allVendors = await db.select().from(vendors);
    const allOutstanding = await db.select().from(outstandingBalances);
    const metadataResult = await db.select().from(appStateMetadata).limit(1);
    
    let lastReceiptNo = 0;
    let lastUpdated = Date.now();
    
    if (metadataResult.length > 0) {
      lastReceiptNo = metadataResult[0].lastReceiptNo;
      lastUpdated = metadataResult[0].lastUpdated || Date.now();
    }
    
    res.json({
      flats: allFlats,
      transactions: allTransactions,
      financialRecords: allFinancialRecords,
      hallBookings: allHallBookings,
      vendors: allVendors,
      outstandingBalances: allOutstanding,
      lastReceiptNo,
      lastUpdated,
      theme: 'DARK',
    });
  } catch (error) {
    console.error('Error fetching state:', error);
    res.status(500).json({ error: 'Failed to fetch state' });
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
            (existing.parkingStickerNo || '') !== (f.parkingStickerNo || '')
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
        receiptNo: Number(rest.receiptNo) || 0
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
          (existing.mobile || '') !== (cleanT.mobile || '')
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
    const existingHBMap = new Map(existingHBs.map((h: any) => [h.id, h]));
    const newHBMap = new Map((state.hallBookings || []).map((h: any) => [h.id, h]));

    const hbToInsert: any[] = [];
    for (const h of (state.hallBookings || [])) {
      const cleanH = {
        ...h,
        amount: Number(h.amount) || 0,
        timestamp: Number(h.timestamp) || 0
      };
      if (!existingHBMap.has(cleanH.id)) {
        hbToInsert.push(cleanH);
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
    if (hbToDeleteIds.length > 0) {
      await tx.delete(hallBookings).where(inArray(hallBookings.id, hbToDeleteIds));
    }

    // 5. Sync vendors
    const existingVendors = await tx.select().from(vendors);
    const existingVendorMap = new Map(existingVendors.map((v: any) => [v.id, v]));
    const newVendorMap = new Map((state.vendors || []).map((v: any) => [v.id, v]));

    const vToInsert: any[] = [];
    for (const v of (state.vendors || [])) {
      const cleanV = {
        ...v,
        defaultAmount: Number(v.defaultAmount) || 0,
        openingBalance: Number(v.openingBalance) || 0
      };
      if (!existingVendorMap.has(cleanV.id)) {
        vToInsert.push(cleanV);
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
    if (vToDeleteIds.length > 0) {
      await tx.delete(vendors).where(inArray(vendors.id, vToDeleteIds));
    }

    // 6. Metadata
    const existingMeta = await tx.select().from(appStateMetadata).limit(1);
    if (existingMeta.length === 0) {
      await tx.insert(appStateMetadata).values([{
        id: 1,
        lastReceiptNo: state.lastReceiptNo || 0,
        lastUpdated: Date.now()
      }]);
    } else {
      await tx.update(appStateMetadata).set({
        lastReceiptNo: state.lastReceiptNo || 0,
        lastUpdated: Date.now()
      }).where(eq(appStateMetadata.id, 1));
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

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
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

  const PORT = 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
