import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Package,
  AlertTriangle,
  XCircle,
  Plus,
  Edit2,
  Trash2,
  Search,
  Layers,
  PackageCheck,
  UtensilsCrossed,
  Link2,
  Calculator,
  Calendar,
  Truck,
  History,
  FileSpreadsheet
} from 'lucide-react';
import BulkPurchaseImportModal from './BulkPurchaseImportModal';
import {
  findMatchingInventoryItem,
  convertQuantity,
  getTodayDateString,
  levenshteinDistance,
  getInventoryBatches,
  getInventoryItemValuation
} from '../utils/storage';

const normalizeMaterialText = (text = '') =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const singularizeWords = (text = '') =>
  normalizeMaterialText(text)
    .split(' ')
    .filter(Boolean)
    .map(w => (w.length > 3 ? w.replace(/(es|s)$/i, '') : w))
    .join(' ');

const squashRepeats = (text = '') => text.replace(/(.)\1+/g, '$1');

const findSimilarInventoryMaterials = (query, inventoryItems = [], excludeId = null) => {
  const qNorm = normalizeMaterialText(query);
  if (!qNorm || qNorm.length < 2) return [];
  const qSing = singularizeWords(query);
  const qSquash = squashRepeats(qSing);

  const scored = [];
  inventoryItems.forEach((item) => {
    if (!item || (excludeId && item.id === excludeId)) return;
    const nameNorm = normalizeMaterialText(item.materialName);
    if (!nameNorm) return;
    const nameSing = singularizeWords(item.materialName);
    const nameSquash = squashRepeats(nameSing);

    const isExactMatch = qNorm === nameNorm || qSing === nameSing || qSquash === nameSquash;
    const dist = levenshteinDistance(qSquash, nameSquash);
    const maxLen = Math.max(qSquash.length, nameSquash.length);
    const isCloseTypo = maxLen >= 4 && dist <= (maxLen >= 8 ? 3 : 2);
    const isPartial = nameNorm.includes(qNorm) || qNorm.includes(nameNorm) || nameSquash.includes(qSquash);

    if (isExactMatch || isCloseTypo || isPartial) {
      scored.push({
        item,
        isDuplicate: isExactMatch || isCloseTypo,
        rank: isExactMatch ? 0 : isCloseTypo ? 1 : 2,
        dist
      });
    }
  });

  return scored
    .sort((a, b) => a.rank - b.rank || a.dist - b.dist)
    .slice(0, 5);
};

const CATEGORIES = ['Dairy', 'Beans & Teas', 'Produce', 'Bakery', 'Packaging', 'Groceries', 'Beverages', 'Spices & Sauces', 'Frozen'];
const UNITS = ['Kg', 'Gram', 'Liters', 'ml', 'Piece', 'Slice', 'Portion', 'Packets', 'Bags', 'Boxes', 'Packs', 'Units'];

// Smart rate formatter: shows both bulk standard rate (Kg/L) and base unit rate (gm/ml)
export const formatStockRate = (item) => {
  const cost = Number(item?.unitCost) || 0;
  const unit = (item?.unit || '').trim().toLowerCase();

  if (unit === 'gram' || unit === 'gm' || unit === 'g') {
    const perKg = cost * 1000;
    const formattedKg = perKg >= 1 ? Math.round(perKg).toLocaleString() : perKg.toFixed(1);
    return {
      primary: `₹${formattedKg}/Kg`,
      secondary: `(₹${cost >= 0.01 ? cost.toFixed(2) : cost}/gm)`,
      factor: 1000,
      bulkUnit: 'Kg'
    };
  }

  if (unit === 'ml' || unit === 'milliliter') {
    const perLiter = cost * 1000;
    const formattedLiter = perLiter >= 1 ? Math.round(perLiter).toLocaleString() : perLiter.toFixed(1);
    return {
      primary: `₹${formattedLiter}/L`,
      secondary: `(₹${cost >= 0.01 ? cost.toFixed(2) : cost}/ml)`,
      factor: 1000,
      bulkUnit: 'Liter'
    };
  }

  return {
    primary: `₹${cost.toLocaleString()}/${item?.unit || 'unit'}`,
    secondary: null,
    factor: 1,
    bulkUnit: item?.unit || 'unit'
  };
};

// Smart quantity formatter: displays both base count and bulk measure (e.g. 3,000 gm (3 Kg))
export const formatStockQuantity = (item) => {
  const stock = Number(item?.currentStock) || 0;
  const unit = (item?.unit || '').trim().toLowerCase();
  const absStock = Math.abs(stock);

  if ((unit === 'gram' || unit === 'gm' || unit === 'g') && absStock >= 1000) {
    const inKg = (stock / 1000).toFixed(absStock % 1000 === 0 ? 0 : 2);
    return {
      primary: `${stock.toLocaleString()} gm`,
      secondary: `(${inKg} Kg)`
    };
  }

  if ((unit === 'ml' || unit === 'milliliter') && absStock >= 1000) {
    const inL = (stock / 1000).toFixed(absStock % 1000 === 0 ? 0 : 2);
    return {
      primary: `${stock.toLocaleString()} ml`,
      secondary: `(${inL} L)`
    };
  }

  return {
    primary: `${stock.toLocaleString()} ${item?.unit || ''}`,
    secondary: null
  };
};

const getDefaultRecipeConfig = (stockUnit) => {
  const u = (stockUnit || '').trim();
  if (u === 'Kg') return { unit: 'Gram', qty: '25' };
  if (u === 'Liters') return { unit: 'ml', qty: '100' };
  return { unit: u || 'Piece', qty: '1' };
};

export default function InventoryTracker({
  inventoryItems = [],
  menuItems = [],
  procurementLogs = [],
  onSaveItem,
  onDeleteItem,
  onAdjustStock,
  onAddProcurement,
  onAddBatchProcurement,
  onDeleteProcurement,
  initialSubTab = 'stock'
}) {
  const [activeSubTab, setActiveSubTab] = useState(initialSubTab); // 'stock' | 'purchases'
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Purchase history filters
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [purchaseCategoryFilter, setPurchaseCategoryFilter] = useState('ALL');

  useEffect(() => {
    if (initialSubTab === 'purchases' || initialSubTab === 'stock') {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Add / Edit Material Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState({
    materialName: '',
    category: 'Groceries',
    unit: 'Kg',
    currentStock: '0',
    unitCost: '0',
    reorderLevel: '5',
    packagingChannel: 'online',
    linkedItemIds: [],
    recipeQuantity: '1',
    recipeUnit: 'Piece',
    recipeItemQuantities: {},
    recipeItemUnits: {}
  });

  // Menu linking search & filters inside Edit modal
  const [packagingSearch, setPackagingSearch] = useState('');
  const [packagingCategory, setPackagingCategory] = useState('ALL');
  const [showLinkedOnly, setShowLinkedOnly] = useState(false);
  const [recordAddedStockAsPurchase, setRecordAddedStockAsPurchase] = useState(true);
  const [duplicateWarningItem, setDuplicateWarningItem] = useState(null);

  // Quick Stock-In / Purchase Modal State
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState({
    materialName: '',
    category: 'Dairy',
    quantity: '',
    unit: 'Kg',
    ratePerUnit: '',
    totalCost: '',
    supplier: '',
    date: getTodayDateString(0)
  });
  const [showPurchaseSuggestions, setShowPurchaseSuggestions] = useState(false);
  const purchaseSuggestRef = useRef(null);

  // Flexible Custom Stock Adjust Modal State (replaces rigid -1/+1/+5)
  const [adjustingItem, setAdjustingItem] = useState(null);
  const [adjustForm, setAdjustForm] = useState({
    mode: 'add', // 'add' | 'reduce'
    quantity: '',
    unit: 'Kg',
    ratePerUnit: '',
    recordAsPurchase: true,
    paymentMode: 'Cash',
    recordAsWastage: true,
    reason: 'Spoiled / Kharab',
    note: ''
  });

  const openAdjustModal = (item) => {
    setAdjustingItem(item);
    const rate = Number(item.latestRate ?? item.unitCost) || 0;
    setAdjustForm({
      mode: 'add',
      quantity: '',
      unit: item.unit || 'Piece',
      ratePerUnit: rate > 0 ? String(Math.round(rate * 10000) / 10000) : '',
      recordAsPurchase: true,
      paymentMode: 'Cash',
      recordAsWastage: true,
      reason: 'Spoiled / Kharab',
      note: ''
    });
  };

  const handleAdjustUnitChange = (newUnit) => {
    const oldUnit = adjustForm.unit;
    const oldRate = Number(adjustForm.ratePerUnit);
    let nextRate = adjustForm.ratePerUnit;
    if (oldRate > 0 && oldUnit && newUnit && oldUnit !== newUnit) {
      const oldPerOneNew = convertQuantity(1, newUnit, oldUnit);
      if (oldPerOneNew > 0) {
        nextRate = String(Math.round(oldRate * oldPerOneNew * 10000) / 10000);
      }
    }
    setAdjustForm(prev => ({ ...prev, unit: newUnit, ratePerUnit: nextRate }));
  };

  const adjustConvertedDelta = useMemo(() => {
    if (!adjustingItem) return 0;
    const q = Number(adjustForm.quantity);
    if (!q || q <= 0) return 0;
    const converted = convertQuantity(q, adjustForm.unit, adjustingItem.unit);
    const rounded = Math.round(converted * 100) / 100;
    return adjustForm.mode === 'reduce' ? -rounded : rounded;
  }, [adjustingItem, adjustForm.quantity, adjustForm.unit, adjustForm.mode]);

  const handleAdjustSubmit = (e) => {
    e.preventDefault();
    if (!adjustingItem || !adjustConvertedDelta) return;
    const rawQty = Number(adjustForm.quantity) || 0;
    const rateInput = Number(adjustForm.ratePerUnit);
    // Convert entered rate per `adjustForm.unit` to rate per `adjustingItem.unit`
    let ratePerInvUnit = Number(adjustingItem.unitCost) || 0;
    if (adjustForm.mode === 'add' && !isNaN(rateInput) && adjustForm.ratePerUnit !== '' && rawQty > 0) {
      const convertedQty = Math.abs(adjustConvertedDelta);
      ratePerInvUnit = convertedQty > 0 ? Math.round(((rawQty * rateInput) / convertedQty) * 10000) / 10000 : rateInput;
    }
    onAdjustStock(adjustingItem.id, adjustConvertedDelta, {
      recordAsPurchase: adjustForm.recordAsPurchase,
      paymentMode: adjustForm.paymentMode,
      recordAsWastage: adjustForm.recordAsWastage,
      reason: adjustForm.note?.trim() || adjustForm.reason,
      ratePerUnit: ratePerInvUnit,
      note: adjustForm.note
    });
    setAdjustingItem(null);
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (purchaseSuggestRef.current && !purchaseSuggestRef.current.contains(e.target)) {
        setShowPurchaseSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Pre-compute menu usage map for every inventory item
  const itemMenuUsageMap = useMemo(() => {
    const usage = new Map();
    inventoryItems.forEach((inv) => {
      const invId = String(inv.id || '').toLowerCase();
      const invName = String(inv.materialName || '').toLowerCase().trim();
      if (inv.category === 'Packaging') {
        const linkedIds = Array.isArray(inv.linkedItemIds) ? inv.linkedItemIds : [];
        const matchedMenus = linkedIds
          .map(id => menuItems.find(m => m.id === id))
          .filter(Boolean)
          .map(m => ({ id: m.id, name: m.name, qty: 1, unit: inv.unit || 'Piece' }));
        usage.set(inv.id, matchedMenus);
      } else {
        const matchedMenus = [];
        menuItems.forEach((m) => {
          if (!Array.isArray(m.recipe)) return;
          const rec = m.recipe.find(r =>
            (r.ingredientId && String(r.ingredientId).toLowerCase() === invId) ||
            (r.name && String(r.name).toLowerCase().trim() === invName)
          );
          if (rec) {
            matchedMenus.push({
              id: m.id,
              name: m.name,
              qty: rec.quantity ?? 1,
              unit: rec.unit || inv.unit || 'Piece'
            });
          }
        });
        usage.set(inv.id, matchedMenus);
      }
    });
    return usage;
  }, [inventoryItems, menuItems]);

  const menuCategories = useMemo(() => {
    const cats = new Set();
    menuItems.forEach(item => {
      if (item.category) cats.add(item.category);
    });
    return Array.from(cats);
  }, [menuItems]);

  const filteredModalMenuItems = useMemo(() => {
    const linkedSet = new Set(formData.linkedItemIds || []);
    return menuItems
      .filter(item => {
        const q = packagingSearch.trim().toLowerCase();
        const matchesSearch = !q ||
          (item.name || '').toLowerCase().includes(q) ||
          (item.category || '').toLowerCase().includes(q);
        const matchesCat = packagingCategory === 'ALL' || item.category === packagingCategory;
        const matchesLinked = !showLinkedOnly || linkedSet.has(item.id);
        return matchesSearch && matchesCat && matchesLinked;
      })
      .sort((a, b) => {
        // Show linked items first so owner sees active mappings right at the top
        const aLinked = linkedSet.has(a.id) ? 0 : 1;
        const bLinked = linkedSet.has(b.id) ? 0 : 1;
        if (aLinked !== bLinked) return aLinked - bLinked;
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [menuItems, packagingSearch, packagingCategory, showLinkedOnly, formData.linkedItemIds]);

  const handleOpenAdd = (initialCategory = 'Groceries') => {
    setEditingItem(null);
    const cat = typeof initialCategory === 'string' && initialCategory ? initialCategory : 'Groceries';
    const initUnit = cat === 'Packaging' ? 'Piece' : 'Kg';
    const defRecipe = getDefaultRecipeConfig(initUnit);
    setFormData({
      materialName: '',
      category: cat,
      unit: initUnit,
      currentStock: '0',
      unitCost: '0',
      reorderLevel: cat === 'Packaging' ? '20' : '5',
      packagingChannel: 'both',
      linkedItemIds: [],
      recipeQuantity: defRecipe.qty,
      recipeUnit: defRecipe.unit,
      recipeItemQuantities: {},
      recipeItemUnits: {}
    });
    setPackagingSearch('');
    setPackagingCategory('ALL');
    setShowLinkedOnly(false);
    setRecordAddedStockAsPurchase(true);
    setDuplicateWarningItem(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    const isPack = item.category === 'Packaging';
    const stockUnit = item.unit || (isPack ? 'Piece' : 'Kg');
    const defRecipe = getDefaultRecipeConfig(stockUnit);

    let linkedIds = [];
    const initialItemQuantities = {};
    const initialItemUnits = {};

    if (isPack) {
      linkedIds = Array.isArray(item.linkedItemIds) ? item.linkedItemIds : [];
    } else {
      const targetId = String(item.id || '').toLowerCase();
      const targetName = String(item.materialName || '').toLowerCase().trim();

      menuItems.forEach(m => {
        if (Array.isArray(m.recipe)) {
          const matchedRec = m.recipe.find(r =>
            (r.ingredientId && String(r.ingredientId).toLowerCase() === targetId) ||
            (r.name && String(r.name).toLowerCase().trim() === targetName)
          );
          if (matchedRec) {
            linkedIds.push(m.id);
            initialItemQuantities[m.id] = matchedRec.quantity !== undefined ? String(matchedRec.quantity) : defRecipe.qty;
            initialItemUnits[m.id] = matchedRec.unit || defRecipe.unit;
          }
        }
      });
    }

    setFormData({
      materialName: item.materialName || '',
      category: item.category || 'Groceries',
      unit: stockUnit,
      currentStock: item.currentStock !== undefined ? String(item.currentStock) : '0',
      unitCost: item.unitCost !== undefined ? String(item.unitCost) : '0',
      reorderLevel: item.reorderLevel !== undefined ? String(item.reorderLevel) : '5',
      packagingChannel: item.packagingChannel || (isPack ? 'online' : 'both'),
      linkedItemIds: linkedIds,
      recipeQuantity: defRecipe.qty,
      recipeUnit: defRecipe.unit,
      recipeItemQuantities: initialItemQuantities,
      recipeItemUnits: initialItemUnits
    });
    setPackagingSearch('');
    setPackagingCategory('ALL');
    setShowLinkedOnly(false);
    setRecordAddedStockAsPurchase(true);
    setDuplicateWarningItem(null);
    setIsModalOpen(true);
  };

  const handleCategoryChange = (newCat) => {
    setFormData(prev => {
      const isSwitchingToPack = newCat === 'Packaging';
      const newUnit = isSwitchingToPack && (prev.unit === 'Kg' || prev.unit === 'Gram' || prev.unit === 'Liters' || prev.unit === 'ml')
        ? 'Piece'
        : prev.unit;
      return {
        ...prev,
        category: newCat,
        unit: newUnit,
        reorderLevel: isSwitchingToPack && prev.reorderLevel === '5' ? '20' : prev.reorderLevel,
        packagingChannel: prev.packagingChannel || 'online'
      };
    });
  };

  const handleUnitChange = (newUnit) => {
    const defRecipe = getDefaultRecipeConfig(newUnit);
    setFormData(prev => ({
      ...prev,
      unit: newUnit,
      recipeUnit: defRecipe.unit,
      recipeQuantity: defRecipe.qty
    }));
  };

  const handleRecipeItemQtyChange = (itemId, val) => {
    setFormData(prev => ({
      ...prev,
      recipeItemQuantities: {
        ...(prev.recipeItemQuantities || {}),
        [itemId]: val
      }
    }));
  };

  const handleRecipeItemUnitChange = (itemId, val) => {
    setFormData(prev => ({
      ...prev,
      recipeItemUnits: {
        ...(prev.recipeItemUnits || {}),
        [itemId]: val
      }
    }));
  };

  const handleApplyCommonToAllSelected = () => {
    setFormData(prev => {
      const nextQtys = { ...(prev.recipeItemQuantities || {}) };
      const nextUnits = { ...(prev.recipeItemUnits || {}) };
      (prev.linkedItemIds || []).forEach(id => {
        nextQtys[id] = prev.recipeQuantity || '1';
        nextUnits[id] = prev.recipeUnit || prev.unit || 'Piece';
      });
      return {
        ...prev,
        recipeItemQuantities: nextQtys,
        recipeItemUnits: nextUnits
      };
    });
  };

  const toggleLinkedItem = (itemId) => {
    setFormData(prev => {
      const current = Array.isArray(prev.linkedItemIds) ? prev.linkedItemIds : [];
      if (current.includes(itemId)) {
        const nextQtys = { ...(prev.recipeItemQuantities || {}) };
        const nextUnits = { ...(prev.recipeItemUnits || {}) };
        delete nextQtys[itemId];
        delete nextUnits[itemId];
        return {
          ...prev,
          linkedItemIds: current.filter(id => id !== itemId),
          recipeItemQuantities: nextQtys,
          recipeItemUnits: nextUnits
        };
      } else {
        return {
          ...prev,
          linkedItemIds: [...current, itemId],
          recipeItemQuantities: {
            ...(prev.recipeItemQuantities || {}),
            [itemId]: prev.recipeItemQuantities?.[itemId] || prev.recipeQuantity || '1'
          },
          recipeItemUnits: {
            ...(prev.recipeItemUnits || {}),
            [itemId]: prev.recipeItemUnits?.[itemId] || prev.recipeUnit || prev.unit || 'Piece'
          }
        };
      }
    });
  };

  const handleSelectAllFiltered = () => {
    setFormData(prev => {
      const current = new Set(Array.isArray(prev.linkedItemIds) ? prev.linkedItemIds : []);
      const allFilteredSelected = filteredModalMenuItems.length > 0 &&
        filteredModalMenuItems.every(item => current.has(item.id));
      const nextQtys = { ...(prev.recipeItemQuantities || {}) };
      const nextUnits = { ...(prev.recipeItemUnits || {}) };

      if (allFilteredSelected) {
        const filteredIds = new Set(filteredModalMenuItems.map(m => m.id));
        filteredModalMenuItems.forEach(m => {
          delete nextQtys[m.id];
          delete nextUnits[m.id];
        });
        return {
          ...prev,
          linkedItemIds: (Array.isArray(prev.linkedItemIds) ? prev.linkedItemIds : []).filter(id => !filteredIds.has(id)),
          recipeItemQuantities: nextQtys,
          recipeItemUnits: nextUnits
        };
      } else {
        filteredModalMenuItems.forEach(item => {
          if (!current.has(item.id)) {
            current.add(item.id);
            nextQtys[item.id] = nextQtys[item.id] || prev.recipeQuantity || '1';
            nextUnits[item.id] = nextUnits[item.id] || prev.recipeUnit || prev.unit || 'Piece';
          }
        });
        return {
          ...prev,
          linkedItemIds: Array.from(current),
          recipeItemQuantities: nextQtys,
          recipeItemUnits: nextUnits
        };
      }
    });
  };

  const similarMaterialMatches = useMemo(
    () => findSimilarInventoryMaterials(formData.materialName, inventoryItems, editingItem?.id),
    [formData.materialName, inventoryItems, editingItem?.id]
  );

  const addedStockDelta = useMemo(() => {
    const newQty = Number(formData.currentStock) || 0;
    const prevQty = editingItem ? (Number(editingItem.currentStock) || 0) : 0;
    return Math.round((newQty - prevQty) * 100) / 100;
  }, [formData.currentStock, editingItem]);

  const commitSaveMaterial = () => {
    const itemToSave = {
      id: editingItem ? editingItem.id : `inv-${Date.now()}`,
      materialName: formData.materialName.trim(),
      category: formData.category,
      currentStock: Number(formData.currentStock) || 0,
      unit: formData.unit,
      reorderLevel: Number(formData.reorderLevel) || 0,
      unitCost: Number(formData.unitCost) || 0,
      packagingChannel: formData.category === 'Packaging' ? formData.packagingChannel : undefined,
      linkedItemIds: formData.category === 'Packaging' ? (Array.isArray(formData.linkedItemIds) ? formData.linkedItemIds : []) : undefined,
      lastUpdated: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const resolvedItemQuantities = {};
    const resolvedItemUnits = {};
    (formData.linkedItemIds || []).forEach(id => {
      const customQty = formData.recipeItemQuantities?.[id];
      const customUnit = formData.recipeItemUnits?.[id];
      resolvedItemQuantities[id] = (customQty !== undefined && customQty !== '')
        ? customQty
        : (formData.recipeQuantity || '1');
      resolvedItemUnits[id] = customUnit || formData.recipeUnit || formData.unit || 'Piece';
    });

    const recipeLinkInfo = formData.category !== 'Packaging' ? {
      itemIds: Array.isArray(formData.linkedItemIds) ? formData.linkedItemIds : [],
      quantity: Number(formData.recipeQuantity) || 1,
      unit: formData.recipeUnit || formData.unit || 'Piece',
      itemQuantities: resolvedItemQuantities,
      itemUnits: resolvedItemUnits,
      syncUnchecked: Boolean(editingItem)
    } : null;

    onSaveItem(itemToSave, recipeLinkInfo, { recordAsPurchase: recordAddedStockAsPurchase });
    setDuplicateWarningItem(null);
    setIsModalOpen(false);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.materialName.trim()) return;

    // Prevent accidental duplicate creation (e.g., "pizzaa boxs" when "Pizza Box" already exists)
    if (!editingItem && !duplicateWarningItem) {
      const strongDup = similarMaterialMatches.find(m => m.isDuplicate);
      if (strongDup) {
        setDuplicateWarningItem(strongDup.item);
        return;
      }
    }

    commitSaveMaterial();
  };

  // --- Quick Stock-In / Purchase Modal Helpers ---
  const openPurchaseModal = (preselectedItem = null) => {
    const today = getTodayDateString(0);
    if (preselectedItem) {
      const prevLog = (procurementLogs || []).find(
        p => String(p?.materialName || '').toLowerCase().trim() === String(preselectedItem.materialName || '').toLowerCase().trim()
      );
      const rawRate = preselectedItem.latestRate ?? prevLog?.ratePerUnit ?? preselectedItem.unitCost ?? '';
      const rate = Number(rawRate);
      setPurchaseForm({
        materialName: preselectedItem.materialName || '',
        category: preselectedItem.category || 'Groceries',
        quantity: '',
        unit: prevLog?.unit || preselectedItem.unit || 'Kg',
        ratePerUnit: rate > 0 ? String(Math.round(rate * 10000) / 10000) : '',
        totalCost: '',
        supplier: prevLog?.supplier || '',
        date: today
      });
    } else {
      setPurchaseForm({
        materialName: '',
        category: 'Groceries',
        quantity: '',
        unit: 'Kg',
        ratePerUnit: '',
        totalCost: '',
        supplier: '',
        date: today
      });
    }
    setShowPurchaseSuggestions(false);
    setIsPurchaseModalOpen(true);
  };

  const purchaseSuggestions = useMemo(() => {
    const q = (purchaseForm.materialName || '').toLowerCase().trim();
    if (!q) return inventoryItems;
    return inventoryItems.filter(i => (i.materialName || '').toLowerCase().includes(q));
  }, [purchaseForm.materialName, inventoryItems]);

  const handleSelectPurchaseMaterial = (item) => {
    const prevLog = (procurementLogs || []).find(
      p => String(p?.materialName || '').toLowerCase().trim() === String(item.materialName || '').toLowerCase().trim()
    );
    const rate = prevLog?.ratePerUnit || item.unitCost || '';
    const roundedRate = rate ? Math.round(Number(rate) * 10000) / 10000 : '';
    const q = Number(purchaseForm.quantity);
    setPurchaseForm(prev => ({
      ...prev,
      materialName: item.materialName,
      category: item.category || prev.category,
      unit: prevLog?.unit || item.unit || prev.unit,
      ratePerUnit: roundedRate ? String(roundedRate) : '',
      totalCost: (q > 0 && roundedRate > 0) ? (q * roundedRate).toFixed(2) : prev.totalCost
    }));
    setShowPurchaseSuggestions(false);
  };

  const handlePurchaseQtyChange = (val) => {
    const q = Number(val);
    const r = Number(purchaseForm.ratePerUnit);
    setPurchaseForm(prev => ({
      ...prev,
      quantity: val,
      totalCost: (q > 0 && r > 0) ? (Math.round(q * r * 100) / 100).toFixed(2) : prev.totalCost
    }));
  };

  const handlePurchaseRateChange = (val) => {
    const r = Number(val);
    const q = Number(purchaseForm.quantity);
    setPurchaseForm(prev => ({
      ...prev,
      ratePerUnit: val,
      totalCost: (q > 0 && r > 0) ? (Math.round(q * r * 100) / 100).toFixed(2) : prev.totalCost
    }));
  };

  const handlePurchaseTotalChange = (val) => {
    const tc = Number(val);
    const q = Number(purchaseForm.quantity);
    setPurchaseForm(prev => ({
      ...prev,
      totalCost: val,
      ratePerUnit: (tc > 0 && q > 0) ? String(Math.round((tc / q) * 10000) / 10000) : prev.ratePerUnit
    }));
  };

  const handlePurchaseUnitChange = (newUnit) => {
    const oldUnit = purchaseForm.unit;
    const oldRate = Number(purchaseForm.ratePerUnit);
    let nextRate = purchaseForm.ratePerUnit;
    let nextTotal = purchaseForm.totalCost;
    if (oldRate > 0 && oldUnit && newUnit && oldUnit !== newUnit) {
      const oldUnitsPerNewUnit = convertQuantity(1, newUnit, oldUnit);
      if (oldUnitsPerNewUnit > 0) {
        const convertedRate = Math.round(oldRate * oldUnitsPerNewUnit * 10000) / 10000;
        nextRate = String(convertedRate);
        const q = Number(purchaseForm.quantity);
        if (q > 0) {
          nextTotal = (Math.round(q * convertedRate * 100) / 100).toFixed(2);
        }
      }
    }
    setPurchaseForm(prev => ({
      ...prev,
      unit: newUnit,
      ratePerUnit: nextRate,
      totalCost: nextTotal
    }));
  };

  const purchaseRateBreakdown = useMemo(() => {
    const q = Number(purchaseForm.quantity);
    const tc = Number(purchaseForm.totalCost);
    if (!q || q <= 0 || !tc || tc <= 0) return null;
    const rate = tc / q;
    const u = (purchaseForm.unit || '').toLowerCase().trim();
    if (u === 'liters' || u === 'liter' || u === 'l') {
      return `₹${rate.toFixed(2)}/${purchaseForm.unit} (₹${(rate / 1000).toFixed(4)}/ml)`;
    }
    if (u === 'kg' || u === 'kilogram') {
      return `₹${rate.toFixed(2)}/${purchaseForm.unit} (₹${(rate / 1000).toFixed(4)}/gm)`;
    }
    return `₹${rate.toFixed(2)} per ${purchaseForm.unit}`;
  }, [purchaseForm.quantity, purchaseForm.totalCost, purchaseForm.unit]);

  const handlePurchaseSubmit = (e) => {
    e.preventDefault();
    const q = Number(purchaseForm.quantity);
    if (!purchaseForm.materialName.trim() || !q || q <= 0) return;
    if (!onAddProcurement) return;

    const trimmedName = purchaseForm.materialName.trim();
    const matched = findMatchingInventoryItem(trimmedName, inventoryItems);
    const finalName = matched ? matched.materialName : trimmedName;
    const now = new Date();
    const rateInput = Number(purchaseForm.ratePerUnit);
    const tcInput = purchaseForm.totalCost !== '' ? Number(purchaseForm.totalCost) : (rateInput >= 0 ? Math.round(q * rateInput * 100) / 100 : 0);
    const calculatedRate = (tcInput && q) ? (tcInput / q) : (rateInput || 0);

    const newEntry = {
      id: `proc-${Date.now()}`,
      materialName: finalName,
      category: purchaseForm.category || matched?.category || 'Groceries',
      quantityReceived: q,
      unit: purchaseForm.unit || matched?.unit || 'Piece',
      ratePerUnit: Math.round(calculatedRate * 10000) / 10000,
      totalCost: tcInput,
      supplier: purchaseForm.supplier.trim(),
      date: purchaseForm.date || getTodayDateString(0),
      time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: now.toISOString()
    };

    onAddProcurement(newEntry, null);
    setIsPurchaseModalOpen(false);
  };

  const matchedPurchaseItem = useMemo(
    () => findMatchingInventoryItem(purchaseForm.materialName, inventoryItems),
    [purchaseForm.materialName, inventoryItems]
  );

  // Derived Statistics
  const totalItems = inventoryItems.length;
  const totalValuation = inventoryItems.reduce((sum, item) => sum + getInventoryItemValuation(item), 0);
  const lowStockCount = inventoryItems.filter(item => item.currentStock > 0 && item.currentStock <= item.reorderLevel).length;
  const outOfStockCount = inventoryItems.filter(item => item.currentStock === 0).length;
  const deficitStockCount = inventoryItems.filter(item => item.currentStock < 0).length;
  const totalPurchaseSpend = useMemo(
    () => procurementLogs.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0),
    [procurementLogs]
  );

  // Filtering & Sorting Stock
  const filteredItems = useMemo(() => {
    const list = inventoryItems.filter(item => {
      const mat = String(item?.materialName || '').toLowerCase();
      const cat = String(item?.category || '').toLowerCase();
      const q = (searchQuery || '').toLowerCase();
      const matchesSearch = mat.includes(q) || cat.includes(q);
      const matchesCat = categoryFilter === 'ALL' || item.category === categoryFilter;

      let matchesStatus = true;
      if (statusFilter === 'LOW') {
        matchesStatus = item.currentStock > 0 && item.currentStock <= item.reorderLevel;
      } else if (statusFilter === 'OUT') {
        matchesStatus = item.currentStock === 0;
      } else if (statusFilter === 'DEFICIT') {
        matchesStatus = item.currentStock < 0;
      } else if (statusFilter === 'OK') {
        matchesStatus = item.currentStock > item.reorderLevel;
      }

      return matchesSearch && matchesCat && matchesStatus;
    });

    return list.sort((a, b) => {
      const timeA = new Date(a.updatedAt || a.lastUpdated || a.createdAt || 0).getTime();
      const timeB = new Date(b.updatedAt || b.lastUpdated || b.createdAt || 0).getTime();
      if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB && timeA > 0 && timeB > 0) {
        return timeB - timeA;
      }
      const numA = Number(String(a.id || '').replace(/\D/g, '')) || 0;
      const numB = Number(String(b.id || '').replace(/\D/g, '')) || 0;
      if (numA !== numB) return numB - numA;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });
  }, [inventoryItems, searchQuery, categoryFilter, statusFilter]);

  // Filtering & Sorting Purchase History
  const filteredPurchaseLogs = useMemo(() => {
    const q = (purchaseSearch || '').toLowerCase().trim();
    const list = procurementLogs.filter(p => {
      const matchesCat = purchaseCategoryFilter === 'ALL' || p.category === purchaseCategoryFilter;
      const matchesSearch = !q ||
        String(p?.materialName || '').toLowerCase().includes(q) ||
        String(p?.supplier || '').toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
    return list.sort((a, b) => {
      const timeA = new Date(a.createdAt || `${a.date || ''} ${a.time || '00:00'}`).getTime();
      const timeB = new Date(b.createdAt || `${b.date || ''} ${b.time || '00:00'}`).getTime();
      if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) return timeB - timeA;
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
  }, [procurementLogs, purchaseSearch, purchaseCategoryFilter]);

  return (
    <div className="space-y-2.5">

      {/* Compact 4-KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => { setActiveSubTab('stock'); setStatusFilter('ALL'); }}
          className={`bg-white rounded-xl px-2.5 py-1.5 border transition-all text-left cursor-pointer group flex items-center justify-between gap-2 shadow-2xs ${
            statusFilter === 'ALL' ? 'border-amber-500 ring-1 ring-amber-500/20' : 'border-stone-200 hover:border-stone-300'
          }`}
        >
          <div className="min-w-0">
            <span className="block text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-stone-500 truncate">
              Total Materials
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <h3 className="text-sm sm:text-base font-black text-stone-900 leading-none">{totalItems}</h3>
              <span className="text-[10px] font-semibold text-stone-400">items</span>
            </div>
          </div>
          <div className="w-6 h-6 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 group-hover:bg-amber-100 transition-colors">
            <Package className="w-3.5 h-3.5" />
          </div>
        </button>

        <div
          className="bg-white rounded-xl px-2.5 py-1.5 border border-stone-200 shadow-2xs flex items-center justify-between gap-2"
          title={`Stock × Rate • Total Purchases: ₹${Math.round(totalPurchaseSpend).toLocaleString()}`}
        >
          <div className="min-w-0">
            <span className="block text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-stone-500 truncate">
              Stock Valuation
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-amber-900 leading-none">₹{Math.round(totalValuation).toLocaleString()}</h3>
              <span className="text-[9px] font-semibold text-stone-400 truncate">Buy ₹{Math.round(totalPurchaseSpend).toLocaleString()}</span>
            </div>
          </div>
          <div className="w-6 h-6 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Layers className="w-3.5 h-3.5" />
          </div>
        </div>

        <button
          type="button"
          onClick={() => { setActiveSubTab('stock'); setStatusFilter(statusFilter === 'LOW' ? 'ALL' : 'LOW'); }}
          className={`bg-white rounded-xl px-2.5 py-1.5 border transition-all text-left cursor-pointer group flex items-center justify-between gap-2 shadow-2xs ${
            statusFilter === 'LOW' ? 'border-amber-500 ring-1 ring-amber-500/20 bg-amber-50/20' : 'border-stone-200 hover:border-stone-300'
          }`}
        >
          <div className="min-w-0">
            <span className="block text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-stone-500 truncate">
              Low Alerts
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <h3 className={`text-sm sm:text-base font-black leading-none ${lowStockCount > 0 ? 'text-amber-700' : 'text-stone-900'}`}>
                {lowStockCount}
              </h3>
              {lowStockCount > 0 && (
                <span className="text-[9px] font-extrabold text-amber-700 bg-amber-100 px-1 py-0.2 rounded">
                  Reorder
                </span>
              )}
            </div>
          </div>
          <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
            lowStockCount > 0 ? 'bg-amber-100 text-amber-800 animate-pulse' : 'bg-stone-100 text-stone-400'
          }`}>
            <AlertTriangle className="w-3.5 h-3.5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => { setActiveSubTab('stock'); setStatusFilter(statusFilter === 'OUT' || statusFilter === 'DEFICIT' ? 'ALL' : deficitStockCount > 0 ? 'DEFICIT' : 'OUT'); }}
          className={`bg-white rounded-xl px-2.5 py-1.5 border transition-all text-left cursor-pointer group flex items-center justify-between gap-2 shadow-2xs ${
            statusFilter === 'OUT' || statusFilter === 'DEFICIT' ? 'border-purple-500 ring-1 ring-purple-500/20 bg-purple-50/20' : 'border-stone-200 hover:border-stone-300'
          }`}
        >
          <div className="min-w-0">
            <span className="block text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-stone-500 truncate">
              {deficitStockCount > 0 ? 'Out / Deficit' : 'Out of Stock'}
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <h3 className={`text-sm sm:text-base font-black leading-none ${deficitStockCount > 0 ? 'text-purple-700' : outOfStockCount > 0 ? 'text-rose-700' : 'text-stone-900'}`}>
                {deficitStockCount > 0 ? `${outOfStockCount + deficitStockCount}` : outOfStockCount}
              </h3>
              {deficitStockCount > 0 ? (
                <span className="text-[9px] font-extrabold text-purple-700 bg-purple-100 px-1 py-0.2 rounded">
                  {deficitStockCount} Deficit
                </span>
              ) : outOfStockCount > 0 ? (
                <span className="text-[9px] font-extrabold text-rose-700 bg-rose-100 px-1 py-0.2 rounded">
                  Urgent
                </span>
              ) : null}
            </div>
          </div>
          <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
            deficitStockCount > 0 ? 'bg-purple-100 text-purple-700' : outOfStockCount > 0 ? 'bg-rose-100 text-rose-700' : 'bg-stone-100 text-stone-400'
          }`}>
            <XCircle className="w-3.5 h-3.5" />
          </div>
        </button>
      </div>

      {/* Unified Sub-Tab Bar + Primary Actions */}
      <div className="bg-white rounded-2xl border border-stone-200 p-3 sm:p-3.5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          {/* Sub-Tabs */}
          <div className="inline-flex bg-stone-100 p-1 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setActiveSubTab('stock')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeSubTab === 'stock' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-amber-600" />
              <span>Stock & Menu Usage ({inventoryItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('purchases')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeSubTab === 'purchases' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <History className="w-3.5 h-3.5 text-emerald-600" />
              <span>Purchase History ({procurementLogs.length})</span>
            </button>
          </div>

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {(onAddBatchProcurement || onAddProcurement) && (
              <button
                type="button"
                onClick={() => setIsBulkImportOpen(true)}
                className="px-3.5 py-2 bg-[#1D2530] hover:bg-[#0C1620] text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <span>Bulk / Bill Import</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleOpenAdd('Groceries')}
              className="px-3.5 py-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white text-xs font-bold rounded-xl shadow-md shadow-amber-600/20 transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Add Material</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        {activeSubTab === 'stock' ? (
          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between pt-2 border-t border-stone-100">
            <div className="w-full sm:w-72 relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search raw materials..."
                className="w-full pl-9 pr-8 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 text-xs font-bold"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="flex-1 sm:flex-initial bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-2 text-xs font-bold text-stone-700 focus:outline-none focus:ring-2 focus:ring-amber-500/20 cursor-pointer"
              >
                <option value="ALL">All Categories</option>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="flex-1 sm:flex-initial bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-2 text-xs font-bold text-stone-700 focus:outline-none focus:ring-2 focus:ring-amber-500/20 cursor-pointer"
              >
                <option value="ALL">All Stock Status</option>
                <option value="OK">In Stock Only</option>
                <option value="LOW">Low Stock Alerts</option>
                <option value="OUT">Out of Stock (0)</option>
                {deficitStockCount > 0 && (
                  <option value="DEFICIT">⚠️ Negative Deficit ({deficitStockCount})</option>
                )}
              </select>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between pt-2 border-t border-stone-100">
            <div className="w-full sm:w-72 relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={purchaseSearch}
                onChange={(e) => setPurchaseSearch(e.target.value)}
                placeholder="Search material or supplier..."
                className="w-full pl-9 pr-8 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
              />
            </div>

            <select
              value={purchaseCategoryFilter}
              onChange={(e) => setPurchaseCategoryFilter(e.target.value)}
              className="bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-2 text-xs font-bold text-stone-700 focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Categories</option>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        )}
      </div>

      {/* MAIN CONTENT: STOCK & MENU USAGE vs PURCHASE HISTORY */}
      {activeSubTab === 'stock' ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 border-b border-stone-100">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-extrabold text-stone-900">Inventory Stock & Menu Usage</h3>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 border border-stone-200">
                {filteredItems.length} items
              </span>
              <span className="text-[11px] text-stone-400 hidden lg:inline">
                • Kisi bhi item ko Edit karke direct uska stock, rate aur har menu item ki alag quantity set karein
              </span>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="text-center py-10 px-4">
              <div className="w-12 h-12 rounded-2xl bg-stone-100 text-stone-400 mx-auto flex items-center justify-center mb-2">
                <Package className="w-6 h-6" />
              </div>
              <p className="text-xs font-bold text-stone-700">No inventory materials found</p>
              <p className="text-[11px] text-stone-400 mt-0.5">Clear filters or click "+ Add Material" above.</p>
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto rounded-xl border border-stone-200">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-50/90 text-stone-600 font-extrabold uppercase tracking-wider text-[10px] border-b border-stone-200">
                      <th className="py-2.5 px-3.5">Material</th>
                      <th className="py-2.5 px-2.5 w-36">Menu Usage</th>
                      <th className="py-2.5 px-3 text-center">Current Stock</th>
                      <th className="py-2.5 px-3 text-right">Khareed Rate</th>
                      <th className="py-2.5 px-3 text-right">Stock Value</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-center">Quick Adjust</th>
                      <th className="py-2.5 px-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-stone-700">
                    {filteredItems.map(item => {
                      const stockVal = getInventoryItemValuation(item);
                      const batches = getInventoryBatches(item);
                      const isDeficit = item.currentStock < 0;
                      const isOut = item.currentStock === 0;
                      const isLow = item.currentStock > 0 && item.currentStock <= item.reorderLevel;
                      const rateMeta = formatStockRate(item);
                      const qtyMeta = formatStockQuantity(item);
                      const linkedMenus = itemMenuUsageMap.get(item.id) || [];

                      return (
                        <tr key={item.id} className="hover:bg-amber-50/40 transition-colors">
                          <td className="py-2.5 px-3.5">
                            <div className="font-bold text-stone-900">{item.materialName}</div>
                            <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold bg-stone-100 text-stone-600 border border-stone-200">
                              {item.category}
                            </span>
                          </td>

                          {/* Linked Menu Usage Column */}
                          <td className="py-2.5 px-2.5 max-w-[145px]">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              className="text-left group cursor-pointer max-w-full"
                              title="Click karke menu items & per-item quantity edit karein"
                            >
                              {linkedMenus.length > 0 ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 group-hover:bg-indigo-100">
                                    <Link2 className="w-3 h-3 shrink-0" />
                                    <span>{linkedMenus.length} {linkedMenus.length === 1 ? 'Item' : 'Items'}</span>
                                  </span>
                                  <div className="text-[10px] text-stone-500 max-w-[130px] truncate">
                                    {linkedMenus.slice(0, 2).map(m => `${m.name} (${m.qty} ${m.unit})`).join(', ')}
                                    {linkedMenus.length > 2 ? ` +${linkedMenus.length - 2}` : ''}
                                  </div>
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 text-stone-500 border border-stone-200 group-hover:bg-amber-100 group-hover:text-amber-900 group-hover:border-amber-300">
                                  <UtensilsCrossed className="w-3 h-3 shrink-0" />
                                  <span>+ Set Usage</span>
                                </span>
                              )}
                            </button>
                          </td>

                          {/* Current Stock */}
                          <td className="py-2.5 px-3 text-center">
                            <div className="flex flex-col items-center">
                              <span className={`font-black text-sm ${
                                isDeficit ? 'text-purple-700' : isOut ? 'text-rose-600' : isLow ? 'text-amber-700' : 'text-stone-900'
                              }`}>
                                {qtyMeta.primary}
                              </span>
                              {qtyMeta.secondary && (
                                <span className="text-[10px] font-bold text-stone-500 bg-stone-100 px-1.5 py-0.2 rounded-md mt-0.5">
                                  {qtyMeta.secondary}
                                </span>
                              )}
                              {batches.length > 1 && (
                                <div className="flex flex-wrap justify-center gap-1 mt-1">
                                  {batches.map((b, bIdx) => (
                                    <span
                                      key={b.id || bIdx}
                                      className={`text-[9px] font-bold px-1.5 py-0.2 rounded border ${
                                        bIdx === 0
                                          ? 'bg-amber-50 text-amber-900 border-amber-300'
                                          : 'bg-sky-50 text-sky-900 border-sky-200'
                                      }`}
                                      title={bIdx === 0 ? 'Active FIFO batch (pehle deduct hoga)' : 'Next FIFO batch'}
                                    >
                                      {b.qty} @ ₹{b.unitCost}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <span className="text-[9px] text-stone-400">Alert ≤ {item.reorderLevel} {item.unit}</span>
                            </div>
                          </td>

                          {/* Khareed Rate */}
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex flex-col items-end">
                              <span className="font-extrabold text-xs text-stone-900">{rateMeta.primary}</span>
                              {rateMeta.secondary && (
                                <span className="text-[10px] font-semibold text-stone-400">{rateMeta.secondary}</span>
                              )}
                            </div>
                          </td>

                          {/* Stock Value */}
                          <td className="py-2.5 px-3 text-right">
                            <span className="font-black text-xs text-amber-900">₹{Math.round(stockVal).toLocaleString()}</span>
                          </td>

                          {/* Status */}
                          <td className="py-2.5 px-3 text-center">
                            {isDeficit ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-900 border border-purple-300">
                                ⚠️ Deficit
                              </span>
                            ) : isOut ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800">
                                Out of Stock
                              </span>
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800">
                                Low Stock
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                In Stock
                              </span>
                            )}
                          </td>

                          {/* Flexible Custom Stock Adjust */}
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => openAdjustModal(item)}
                              className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-amber-100 text-stone-800 hover:text-amber-950 font-extrabold text-[11px] border border-stone-300 hover:border-amber-300 cursor-pointer active:scale-95 transition-all"
                              title="Apni marzi se koi bhi quantity & unit (+ Add ya - Minus) adjust karein"
                            >
                              ± Adjust Stock
                            </button>
                          </td>

                          {/* Actions: Edit, Delete */}
                          <td className="py-2.5 px-3 text-center">
                            <div className="flex items-center justify-center space-x-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                className="p-1.5 text-stone-600 hover:text-amber-800 hover:bg-amber-50 rounded-lg cursor-pointer transition-colors"
                                title="Edit Material, Stock, Rate & Menu Usage"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteItem(item.id)}
                                className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                                title="Delete Material"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards View */}
              <div className="md:hidden space-y-2.5">
                {filteredItems.map(item => {
                  const stockVal = getInventoryItemValuation(item);
                  const batches = getInventoryBatches(item);
                  const isOut = item.currentStock <= 0;
                  const isLow = item.currentStock > 0 && item.currentStock <= item.reorderLevel;
                  const rateMeta = formatStockRate(item);
                  const qtyMeta = formatStockQuantity(item);
                  const linkedMenus = itemMenuUsageMap.get(item.id) || [];

                  return (
                    <div key={item.id} className="p-3 bg-stone-50/70 border border-stone-200 rounded-xl space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h4 className="font-bold text-stone-900 text-xs truncate">{item.materialName}</h4>
                          <span className="text-[10px] font-semibold text-stone-600 bg-white px-2 py-0.2 rounded-md border border-stone-200 shrink-0">
                            {item.category}
                          </span>
                        </div>

                        <div className="flex items-center space-x-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="p-1 text-stone-600 hover:text-amber-800 hover:bg-amber-50 rounded-lg cursor-pointer"
                            title="Edit Item & Menu Usage"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            className="p-1 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            title="Delete Item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 bg-white p-2 rounded-xl border border-stone-200/80 text-center">
                        <div>
                          <span className="text-[9px] text-stone-400 font-extrabold block uppercase">Current Stock</span>
                          <span className={`text-xs font-black block ${isOut ? 'text-rose-600' : isLow ? 'text-amber-700' : 'text-stone-900'}`}>
                            {qtyMeta.primary}
                          </span>
                          {qtyMeta.secondary && <span className="text-[9px] font-bold text-stone-500 block">{qtyMeta.secondary}</span>}
                        </div>
                        <div>
                          <span className="text-[9px] text-stone-400 font-extrabold block uppercase">Khareed Rate</span>
                          <span className="text-xs font-bold text-stone-800 block">{rateMeta.primary}</span>
                          {rateMeta.secondary && <span className="text-[9px] text-stone-400 block">{rateMeta.secondary}</span>}
                        </div>
                        <div>
                          <span className="text-[9px] text-stone-400 font-extrabold block uppercase">Stock Value</span>
                          <span className="text-xs font-black text-amber-900 block">₹{Math.round(stockVal).toLocaleString()}</span>
                        </div>
                      </div>

                      {batches.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1 bg-white px-2 py-1.5 rounded-lg border border-stone-200 text-[9px]">
                          <span className="font-extrabold text-stone-500 uppercase mr-0.5">FIFO Rates:</span>
                          {batches.map((b, bIdx) => (
                            <span
                              key={b.id || bIdx}
                              className={`font-bold px-1.5 py-0.2 rounded border ${
                                bIdx === 0 ? 'bg-amber-50 text-amber-900 border-amber-300' : 'bg-sky-50 text-sky-900 border-sky-200'
                              }`}
                            >
                              {b.qty} @ ₹{b.unitCost}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Linked Menu Summary Row */}
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(item)}
                        className="w-full text-left px-2.5 py-1.5 bg-white rounded-lg border border-stone-200 text-[10px] flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-bold text-indigo-800 flex items-center gap-1 truncate">
                          <Link2 className="w-3 h-3 shrink-0" />
                          {linkedMenus.length > 0
                            ? `${linkedMenus.length} Menu Items: ${linkedMenus.slice(0, 2).map(m => `${m.name} (${m.qty} ${m.unit})`).join(', ')}`
                            : 'Tap to link Menu Items & quantities'}
                        </span>
                        <span className="text-amber-700 font-bold shrink-0 ml-2">Edit →</span>
                      </button>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-200/60">
                        <div>
                          {isOut ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800">
                              🚫 Out
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800">
                              ⚡ Low ({item.reorderLevel})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              ✓ In Stock
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => openAdjustModal(item)}
                          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-amber-100 text-stone-800 font-extrabold text-[11px] border border-stone-300 cursor-pointer"
                        >
                          ± Adjust Stock
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        /* PURCHASE / STOCK-IN HISTORY SUB-TAB */
        <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100">
            <div>
              <h3 className="text-sm font-extrabold text-stone-900">Purchase / Stock-In History</h3>
              <p className="text-[11px] text-stone-500">
                Total Purchase Spend: <strong className="text-stone-900">₹{Math.round(totalPurchaseSpend).toLocaleString()}</strong> across {procurementLogs.length} bills
              </p>
            </div>
            {onAddProcurement && (
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setIsBulkImportOpen(true)}
                  className="px-3.5 py-2 bg-[#C52031] hover:bg-[#A91B2A] text-white text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Bulk / Bill Import</span>
                </button>
                <button
                  type="button"
                  onClick={() => openPurchaseModal(null)}
                  className="px-3.5 py-2 bg-stone-900 hover:bg-stone-800 text-amber-300 text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Purchase Entry</span>
                </button>
              </div>
            )}
          </div>

          {filteredPurchaseLogs.length === 0 ? (
            <div className="text-center py-10 px-4">
              <PackageCheck className="w-10 h-10 mx-auto mb-2 text-stone-300" />
              <p className="text-xs font-bold text-stone-700">No purchase entries found</p>
              <p className="text-[11px] text-stone-400 mt-0.5">Use "± Adjust Stock" or click "New Purchase Entry" to log purchased stock.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-stone-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-stone-50 text-stone-600 font-extrabold uppercase tracking-wider text-[10px] border-b border-stone-200">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Material</th>
                    <th className="py-2.5 px-3">Supplier</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Rate</th>
                    <th className="py-2.5 px-3 text-right">Total Cost</th>
                    <th className="py-2.5 px-3 text-center">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-stone-700">
                  {filteredPurchaseLogs.map(log => (
                    <tr key={log.id} className="hover:bg-amber-50/40">
                      <td className="py-2.5 px-3 whitespace-nowrap text-stone-500 font-medium">
                        <div>{log.date || '—'}</div>
                        {log.time && <div className="text-[10px] text-stone-400">{log.time}</div>}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-stone-900">{log.materialName}</div>
                        <span className="text-[10px] text-stone-500">{log.category || 'Groceries'}</span>
                      </td>
                      <td className="py-2.5 px-3 text-stone-600">{log.supplier || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-stone-900">
                        {log.quantityReceived} {log.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right text-stone-600">
                        ₹{Number(log.ratePerUnit || 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-black text-amber-900">
                        ₹{Number(log.totalCost || 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {onDeleteProcurement && (
                          <button
                            type="button"
                            onClick={() => onDeleteProcurement(log.id)}
                            className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            title="Delete purchase & adjust stock"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT INVENTORY MATERIAL + DIRECT MENU USAGE MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-stone-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-auto">

            {/* Modal Header */}
            <div className="shrink-0 bg-stone-950 text-white px-5 sm:px-6 py-3.5 flex items-center justify-between border-b border-stone-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                  {formData.category === 'Packaging' ? <Package className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
                </div>
                <div>
                  <h3 className="text-sm font-black text-amber-300">
                    {editingItem
                      ? (formData.category === 'Packaging' ? 'Edit Packaging Material' : 'Edit Material & Menu Usage')
                      : (formData.category === 'Packaging' ? 'Add Packaging Material' : 'Add Raw Material')}
                  </h3>
                  <p className="text-[10px] text-stone-400">
                    Stock, Rate aur har Menu Item ki alag quantity yahin se set karein
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-stone-400 hover:text-white text-base font-bold w-7 h-7 flex items-center justify-center rounded-xl hover:bg-stone-800 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form id="inventory-material-form" onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">

                {/* Material Name */}
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">
                    {formData.category === 'Packaging' ? 'Packaging Item Name *' : 'Material Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.materialName}
                    onChange={(e) => {
                      setFormData({ ...formData, materialName: e.target.value });
                      setDuplicateWarningItem(null);
                    }}
                    placeholder={
                      formData.category === 'Packaging'
                        ? 'e.g. Pizza Box 7", Paper Plate Medium, Shake Glass, Burger Bag'
                        : 'e.g. Whole Milk, Coffee Beans, Burger Buns, Mozzarella Cheese'
                    }
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-semibold bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />

                  {/* Live Similar / Existing Inventory Suggestions */}
                  {similarMaterialMatches.length > 0 && (
                    <div className="mt-2 p-2.5 bg-amber-50 border border-amber-300 rounded-xl space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-950">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          {similarMaterialMatches.some(m => m.isDuplicate)
                            ? 'Yeh material (ya milta-julta naam) Inventory me pehle se hai:'
                            : 'Milte-julte existing materials:'}
                        </span>
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto">
                        {similarMaterialMatches.map(({ item: match, isDuplicate }) => (
                          <div
                            key={match.id}
                            onClick={() => {
                              setIsModalOpen(false);
                              openPurchaseModal(match);
                            }}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                              isDuplicate ? 'bg-white hover:bg-emerald-50/70 border-amber-400' : 'bg-white/80 hover:bg-emerald-50/50 border-stone-200'
                            }`}
                            title="Click karke seedha iska naya stock aur rate add karein"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-stone-900 truncate block">{match.materialName}</span>
                              <span className="text-[10px] text-stone-500">
                                Stock: <strong>{match.currentStock} {match.unit}</strong> • Rate: <strong>₹{match.unitCost || 0}/{match.unit}</strong> • {match.category}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="px-2 py-1 bg-emerald-600 text-white rounded-md text-[10px] font-extrabold">
                                + Add Stock
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEdit(match);
                                }}
                                className="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-950 rounded-md text-[10px] font-extrabold cursor-pointer"
                              >
                                Edit Rules
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Duplicate Save Guard Banner */}
                  {duplicateWarningItem && (
                    <div className="mt-2 p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-xs space-y-2">
                      <p className="font-bold text-rose-900">
                        ⚠️ "{duplicateWarningItem.materialName}" pehle se maujood hai! Naya duplicate item banane ke bajaye existing item update karein?
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(duplicateWarningItem)}
                          className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          Open "{duplicateWarningItem.materialName}"
                        </button>
                        {onAddProcurement && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsModalOpen(false);
                              openPurchaseModal(duplicateWarningItem);
                            }}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            + Add Stock In
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={commitSaveMaterial}
                          className="px-2.5 py-1 bg-white border border-rose-300 text-rose-700 hover:bg-rose-100 rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          Nahi, Alag Item Banayein
                        </button>
                      </div>
                    </div>
                  )}

                  {formData.category === 'Packaging' && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5 items-center">
                      <span className="text-[10px] text-stone-400 font-medium">Quick Suggestions:</span>
                      {['Pizza Box 7"', 'Burger Box', 'Paper Plate', 'Coffee Cup', 'Shake Glass', 'Parcel Bag'].map(preset => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, materialName: preset }))}
                          className="text-[10px] px-2 py-0.5 rounded-md bg-stone-100 hover:bg-amber-100 text-stone-700 hover:text-amber-900 font-semibold border border-stone-200 cursor-pointer"
                        >
                          + {preset}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Category, Unit, Stock, Rate, Alert Level */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">Category *</label>
                    <select
                      value={formData.category}
                      onChange={(e) => handleCategoryChange(e.target.value)}
                      className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-bold bg-stone-50 text-stone-800 focus:outline-none"
                    >
                      {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">Stock Unit *</label>
                    <select
                      value={formData.unit}
                      onChange={(e) => handleUnitChange(e.target.value)}
                      className="w-full px-2.5 py-2 border border-stone-300 rounded-xl text-xs font-bold bg-stone-50 text-stone-800 focus:outline-none"
                    >
                      {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">
                      Low Alert ({formData.unit})
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="any"
                      value={formData.reorderLevel}
                      onChange={(e) => setFormData({ ...formData, reorderLevel: e.target.value })}
                      className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-semibold bg-stone-50 text-stone-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Direct Stock & Cost Rate */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-stone-50 rounded-2xl border border-stone-200">
                  <div>
                    <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">
                      {editingItem ? `Current Stock (${formData.unit})` : `Opening Stock (${formData.unit})`}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={formData.currentStock}
                      onChange={(e) => setFormData({ ...formData, currentStock: e.target.value })}
                      className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-black bg-white text-stone-900 focus:outline-none focus:border-amber-500"
                    />
                    {addedStockDelta > 0 ? (
                      <label className="mt-1.5 flex items-center gap-1.5 text-[10px] font-bold text-emerald-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={recordAddedStockAsPurchase}
                          onChange={(e) => setRecordAddedStockAsPurchase(e.target.checked)}
                          className="w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer"
                        />
                        <span>+{addedStockDelta} {formData.unit} ko Purchased Stock (Purchase History) me bhi add karein</span>
                      </label>
                    ) : (
                      <p className="text-[10px] text-stone-400 mt-0.5">Direct stock set ya correct karein</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">
                      Khareed Rate (₹ per {formData.unit})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={formData.unitCost}
                      onChange={(e) => setFormData({ ...formData, unitCost: e.target.value })}
                      className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-black bg-white text-stone-900 focus:outline-none focus:border-amber-500"
                    />
                    {(formData.unit === 'Gram' || formData.unit === 'ml') && Number(formData.unitCost) > 0 && (
                      <p className="text-[10px] text-emerald-700 font-bold mt-0.5">
                        = ₹{Math.round(Number(formData.unitCost) * 1000).toLocaleString()} per {formData.unit === 'Gram' ? 'Kg' : 'Liter'}
                      </p>
                    )}
                  </div>
                </div>

                {/* PACKAGING RULES SECTION */}
                {formData.category === 'Packaging' ? (
                  <div className="bg-amber-50/80 border border-amber-300/80 rounded-2xl p-3.5 sm:p-4 space-y-3.5">
                    <div className="flex items-center gap-2 pb-2 border-b border-amber-200/80">
                      <span className="text-lg">📦</span>
                      <div>
                        <h4 className="text-xs font-black text-amber-950 uppercase tracking-wide">
                          Smart Packaging Auto-Deduction Rules
                        </h4>
                        <p className="text-[10px] text-amber-800">
                          Chunein ki ye packaging kab aur kis menu item ke sath deduct hogi
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {[
                        { id: 'online', icon: '📦', title: 'Parcel Only', desc: 'Zomato, Swiggy & Parcel' },
                        { id: 'dinein', icon: '🍽️', title: 'Dine-In Plate', desc: 'Counter & Table serve' },
                        { id: 'both', icon: '🔄', title: 'Dono Me (Both)', desc: 'Glasses, Cups, Bags' }
                      ].map(opt => (
                        <div
                          key={opt.id}
                          onClick={() => setFormData({ ...formData, packagingChannel: opt.id })}
                          className={`p-2.5 rounded-xl border-2 transition-all cursor-pointer text-left ${
                            formData.packagingChannel === opt.id
                              ? 'bg-white border-amber-500 ring-2 ring-amber-500/20 shadow-xs'
                              : 'bg-white/70 border-stone-200 hover:border-amber-300'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-base">{opt.icon}</span>
                            <span className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                              formData.packagingChannel === opt.id ? 'border-amber-600 bg-amber-600' : 'border-stone-300'
                            }`}>
                              {formData.packagingChannel === opt.id && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                          </div>
                          <h5 className="text-xs font-extrabold text-stone-900">{opt.title}</h5>
                          <p className="text-[10px] text-stone-500">{opt.desc}</p>
                        </div>
                      ))}
                    </div>

                    {/* Menu Items Checklist for Packaging */}
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[11px] font-black text-stone-800 uppercase">
                          Kin Menu Items Ke Sath Jayega? ({(formData.linkedItemIds || []).length})
                        </span>
                        <div className="flex items-center gap-1.5">
                          {filteredModalMenuItems.length > 0 && (
                            <button
                              type="button"
                              onClick={handleSelectAllFiltered}
                              className="text-[10px] px-2 py-0.5 rounded-md bg-white border border-amber-300 text-amber-900 font-extrabold hover:bg-amber-100 cursor-pointer"
                            >
                              {filteredModalMenuItems.every(m => (formData.linkedItemIds || []).includes(m.id)) ? 'Deselect Shown' : 'Select Shown'}
                            </button>
                          )}
                          {(formData.linkedItemIds || []).length > 0 && (
                            <button
                              type="button"
                              onClick={() => setFormData({ ...formData, linkedItemIds: [] })}
                              className="text-[10px] px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 font-bold hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            >
                              Clear All
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="bg-white/80 p-2 rounded-xl border border-stone-200 space-y-2 mb-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
                          <input
                            type="text"
                            value={packagingSearch}
                            onChange={(e) => setPackagingSearch(e.target.value)}
                            placeholder="Menu item search karein..."
                            className="w-full pl-8 pr-7 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        {menuCategories.length > 0 && (
                          <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[10px] scrollbar-none">
                            <button
                              type="button"
                              onClick={() => setPackagingCategory('ALL')}
                              className={`px-2 py-0.5 rounded-full font-bold shrink-0 cursor-pointer ${packagingCategory === 'ALL' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600'}`}
                            >
                              All ({menuItems.length})
                            </button>
                            {menuCategories.map(cat => (
                              <button
                                key={cat}
                                type="button"
                                onClick={() => setPackagingCategory(cat)}
                                className={`px-2 py-0.5 rounded-full font-bold shrink-0 cursor-pointer ${packagingCategory === cat ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600'}`}
                              >
                                {cat}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="bg-white border border-stone-200 rounded-xl p-2 max-h-48 overflow-y-auto space-y-1">
                        {filteredModalMenuItems.length === 0 ? (
                          <p className="text-[11px] text-stone-400 text-center py-4">Koi matching menu item nahi mila.</p>
                        ) : (
                          filteredModalMenuItems.map(item => {
                            const isSelected = (formData.linkedItemIds || []).includes(item.id);
                            return (
                              <label
                                key={item.id}
                                className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                                  isSelected ? 'bg-amber-100/80 text-stone-950 font-bold border border-amber-200' : 'hover:bg-stone-50 text-stone-700'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => toggleLinkedItem(item.id)}
                                    className="w-3.5 h-3.5 rounded text-amber-600 cursor-pointer shrink-0"
                                  />
                                  <span className="truncate">{item.name}</span>
                                </div>
                                <span className="text-[9px] bg-stone-100 text-stone-600 px-1.5 py-0.2 rounded font-semibold shrink-0 ml-2">
                                  {item.category}
                                </span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  /* NON-PACKAGING: DIRECT PER-ITEM MENU USAGE & QUANTITIES */
                  <div className="bg-amber-50/70 border border-amber-300/80 rounded-2xl p-3.5 sm:p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-200/80">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">👨‍🍳</span>
                        <div>
                          <h4 className="text-xs font-black text-amber-950 uppercase tracking-wide">
                            Menu Items me Use & Alag-Alag Quantity
                          </h4>
                          <p className="text-[10px] text-amber-800">
                            Tick karein ki yeh material kis-kis menu item me lagega aur har item me kitni quantity use hogi
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-200 text-amber-950 shrink-0">
                        {(formData.linkedItemIds || []).length} Linked
                      </span>
                    </div>

                    {/* Optional Quick Bulk-Fill Helper */}
                    <div className="bg-white/90 p-2.5 rounded-xl border border-amber-200/90 flex flex-wrap items-end gap-2">
                      <div className="flex-1 min-w-[90px]">
                        <span className="text-[10px] text-stone-500 font-semibold block mb-0.5">Default Qty (Naye tick ke liye)</span>
                        <input
                          type="number"
                          step="any"
                          min="0.0001"
                          value={formData.recipeQuantity}
                          onChange={(e) => setFormData(prev => ({ ...prev, recipeQuantity: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-extrabold text-stone-900 focus:outline-none"
                        />
                      </div>
                      <div className="flex-1 min-w-[90px]">
                        <span className="text-[10px] text-stone-500 font-semibold block mb-0.5">Default Unit</span>
                        <select
                          value={formData.recipeUnit}
                          onChange={(e) => setFormData(prev => ({ ...prev, recipeUnit: e.target.value }))}
                          className="w-full px-2 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-bold text-stone-800 focus:outline-none"
                        >
                          {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </div>
                      {(formData.linkedItemIds || []).length > 0 && (
                        <button
                          type="button"
                          onClick={handleApplyCommonToAllSelected}
                          className="px-2.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 rounded-lg text-[10px] font-extrabold cursor-pointer transition-colors"
                          title="Sabhi selected items me yahi quantity/unit apply karein"
                        >
                          Apply to All Selected
                        </button>
                      )}
                    </div>

                    {/* Search, Filter & Linked-Only Toggle */}
                    <div className="bg-white/80 p-2 rounded-xl border border-stone-200 space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
                          <input
                            type="text"
                            value={packagingSearch}
                            onChange={(e) => setPackagingSearch(e.target.value)}
                            placeholder="Menu item search karein..."
                            className="w-full pl-8 pr-7 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowLinkedOnly(v => !v)}
                          className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold border cursor-pointer shrink-0 ${
                            showLinkedOnly
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-stone-100 text-stone-700 border-stone-200 hover:bg-stone-200'
                          }`}
                        >
                          Linked Only ({(formData.linkedItemIds || []).length})
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[10px] scrollbar-none">
                          <button
                            type="button"
                            onClick={() => setPackagingCategory('ALL')}
                            className={`px-2 py-0.5 rounded-full font-bold shrink-0 cursor-pointer ${packagingCategory === 'ALL' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600'}`}
                          >
                            All ({menuItems.length})
                          </button>
                          {menuCategories.map(cat => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setPackagingCategory(cat)}
                              className={`px-2 py-0.5 rounded-full font-bold shrink-0 cursor-pointer ${packagingCategory === cat ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600'}`}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {filteredModalMenuItems.length > 0 && (
                            <button
                              type="button"
                              onClick={handleSelectAllFiltered}
                              className="text-[10px] px-2 py-0.5 rounded-md bg-white border border-amber-300 text-amber-900 font-extrabold hover:bg-amber-100 cursor-pointer"
                            >
                              {filteredModalMenuItems.every(m => (formData.linkedItemIds || []).includes(m.id)) ? 'Deselect Shown' : 'Select Shown'}
                            </button>
                          )}
                          {(formData.linkedItemIds || []).length > 0 && (
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, linkedItemIds: [], recipeItemQuantities: {}, recipeItemUnits: {} }))}
                              className="text-[10px] px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 font-bold hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            >
                              Clear All
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Menu Items List with Independent Per-Item Qty + Unit */}
                    <div className="bg-white border border-stone-200 rounded-xl p-2 max-h-60 overflow-y-auto space-y-1.5">
                      {filteredModalMenuItems.length === 0 ? (
                        <p className="text-[11px] text-stone-400 text-center py-4">
                          {menuItems.length === 0 ? 'Menu me koi items nahi hain.' : 'Koi matching menu item nahi mila.'}
                        </p>
                      ) : (
                        filteredModalMenuItems.map(item => {
                          const isSelected = (formData.linkedItemIds || []).includes(item.id);
                          const itemQty = formData.recipeItemQuantities?.[item.id] ?? (formData.recipeQuantity || '1');
                          const itemUnit = formData.recipeItemUnits?.[item.id] ?? (formData.recipeUnit || formData.unit || 'Piece');

                          // Live cost preview for this portion
                          let portionCost = 0;
                          if (isSelected && Number(formData.unitCost) > 0 && Number(itemQty) > 0) {
                            const qtyInStockUnit = convertQuantity(Number(itemQty), itemUnit, formData.unit);
                            portionCost = qtyInStockUnit * Number(formData.unitCost);
                          }

                          return (
                            <div
                              key={item.id}
                              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-xl text-xs transition-all ${
                                isSelected ? 'bg-amber-100/90 text-stone-950 border border-amber-300' : 'hover:bg-stone-50 text-stone-700 border border-transparent'
                              }`}
                            >
                              <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleLinkedItem(item.id)}
                                  className="w-4 h-4 rounded text-amber-600 cursor-pointer shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-bold truncate text-xs">{item.name}</div>
                                  <div className="flex items-center gap-1.5 text-[10px] text-stone-500">
                                    <span>₹{item.price}</span>
                                    <span>•</span>
                                    <span className="bg-stone-200/80 text-stone-700 px-1.5 py-0.2 rounded font-semibold text-[9px]">{item.category}</span>
                                    {portionCost > 0 && (
                                      <span className="text-emerald-700 font-bold">• Cost: ₹{portionCost.toFixed(2)}</span>
                                    )}
                                  </div>
                                </div>
                              </label>

                              {isSelected && (
                                <div className="flex items-center gap-1.5 shrink-0 bg-white px-2 py-1 rounded-lg border border-amber-300 shadow-2xs self-end sm:self-center">
                                  <span className="text-[10px] text-stone-500 font-bold">Use:</span>
                                  <input
                                    type="number"
                                    step="any"
                                    min="0.0001"
                                    value={itemQty}
                                    onChange={(e) => handleRecipeItemQtyChange(item.id, e.target.value)}
                                    onClick={(e) => e.stopPropagation()}
                                    className="w-16 px-1.5 py-0.5 text-center font-black text-xs text-amber-950 bg-amber-50/70 border border-amber-300 rounded focus:outline-none focus:ring-1 focus:ring-amber-500"
                                  />
                                  <select
                                    value={itemUnit}
                                    onChange={(e) => handleRecipeItemUnitChange(item.id, e.target.value)}
                                    onClick={(e) => e.stopPropagation()}
                                    className="px-1.5 py-0.5 text-[11px] font-bold text-stone-800 bg-stone-50 border border-stone-300 rounded focus:outline-none"
                                  >
                                    {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                                  </select>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

              </div>

              {/* Sticky Footer */}
              <div className="shrink-0 px-4 sm:px-6 py-3.5 bg-stone-50 border-t border-stone-200 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs text-stone-600 font-bold hover:bg-stone-200 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white font-black rounded-xl shadow-md shadow-amber-600/20 cursor-pointer active:scale-95 flex items-center gap-1.5"
                >
                  <span>{editingItem ? 'Save Changes' : 'Save Material'}</span>
                  <span>✓</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK PURCHASE / STOCK-IN MODAL */}
      {isPurchaseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-stone-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-auto">
            <div className="bg-stone-950 text-white px-5 py-3.5 flex items-center justify-between border-b border-stone-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <PackageCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-amber-300">Stock In / Log Purchase</h3>
                  <p className="text-[10px] text-stone-400">Stock automatically badhega aur khareed rate update hoga</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPurchaseModalOpen(false)}
                className="text-stone-400 hover:text-white text-base font-bold w-7 h-7 flex items-center justify-center rounded-xl hover:bg-stone-800 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handlePurchaseSubmit} className="p-4 sm:p-5 space-y-3.5">
              {/* Existing Material Info & FIFO Preview Banner */}
              {matchedPurchaseItem && (
                <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl text-[11px] text-indigo-950 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold">✓ "{matchedPurchaseItem.materialName}" pehle se set hai</span>
                    <span className="font-bold bg-white px-2 py-0.5 rounded border border-indigo-200">
                      Stock: {matchedPurchaseItem.currentStock} {matchedPurchaseItem.unit} @ ₹{matchedPurchaseItem.unitCost || 0}
                    </span>
                  </div>
                  <p className="text-[10px] text-indigo-800">
                    Menu items &amp; recipe use pehle se saved hain — bas kitni quantity kharidi aur rate dal dein.
                  </p>
                  {purchaseForm.ratePerUnit !== '' &&
                    Number(matchedPurchaseItem.currentStock) > 0 &&
                    Math.abs(Number(purchaseForm.ratePerUnit) - (Number(matchedPurchaseItem.unitCost) || 0)) > 0.001 && (
                    <div className="pt-1 border-t border-indigo-200/80 text-[10px] font-bold text-amber-900">
                      ⚡ FIFO Rate Active: Purana {matchedPurchaseItem.currentStock} {matchedPurchaseItem.unit} pehle ₹{matchedPurchaseItem.unitCost || 0} me deduct hoga, fir naya stock ₹{purchaseForm.ratePerUnit} me deduct hoga!
                    </div>
                  )}
                </div>
              )}

              {/* Material Name with Autocomplete */}
              <div className="relative" ref={purchaseSuggestRef}>
                <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">
                  Material Name *
                </label>
                <input
                  type="text"
                  required
                  value={purchaseForm.materialName}
                  onFocus={() => setShowPurchaseSuggestions(true)}
                  onChange={(e) => {
                    setPurchaseForm({ ...purchaseForm, materialName: e.target.value });
                    setShowPurchaseSuggestions(true);
                  }}
                  placeholder="Material type ya select karein..."
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-bold bg-stone-50 text-stone-900 focus:outline-none focus:border-amber-500"
                />
                {showPurchaseSuggestions && purchaseSuggestions.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-stone-200 rounded-xl shadow-xl max-h-44 overflow-y-auto divide-y divide-stone-100">
                    {purchaseSuggestions.slice(0, 12).map(item => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectPurchaseMaterial(item)}
                        className="w-full text-left px-3 py-2 hover:bg-amber-50 text-xs flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-bold text-stone-900">{item.materialName}</span>
                        <span className="text-[10px] text-stone-500">
                          {item.currentStock} {item.unit} • {item.category}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">Category</label>
                  <select
                    value={purchaseForm.category}
                    onChange={(e) => setPurchaseForm({ ...purchaseForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-bold bg-stone-50"
                  >
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">Purchase Unit *</label>
                  <select
                    value={purchaseForm.unit}
                    onChange={(e) => handlePurchaseUnitChange(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-bold bg-stone-50"
                  >
                    {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">Quantity *</label>
                  <input
                    type="number"
                    required
                    step="any"
                    min="0.0001"
                    value={purchaseForm.quantity}
                    onChange={(e) => handlePurchaseQtyChange(e.target.value)}
                    placeholder="e.g. 5"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-black bg-stone-50 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">Rate (₹/{purchaseForm.unit})</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={purchaseForm.ratePerUnit}
                    onChange={(e) => handlePurchaseRateChange(e.target.value)}
                    placeholder="₹"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-bold bg-stone-50 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">Total Bill (₹)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={purchaseForm.totalCost}
                    onChange={(e) => handlePurchaseTotalChange(e.target.value)}
                    placeholder="Auto: Qty × Rate"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-black bg-amber-50/70 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {purchaseRateBreakdown && (
                <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-800 font-bold flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 shrink-0" />
                  <span>Calculated Rate: {purchaseRateBreakdown}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1 flex items-center gap-1">
                    <Truck className="w-3 h-3" /> Supplier (Optional)
                  </label>
                  <input
                    type="text"
                    value={purchaseForm.supplier}
                    onChange={(e) => setPurchaseForm({ ...purchaseForm, supplier: e.target.value })}
                    placeholder="Vendor / Mandi name"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs bg-stone-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1 flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> Date
                  </label>
                  <input
                    type="date"
                    value={purchaseForm.date}
                    onChange={(e) => setPurchaseForm({ ...purchaseForm, date: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-bold bg-stone-50"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-stone-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setIsPurchaseModalOpen(false)}
                  className="px-4 py-2 text-xs text-stone-600 font-bold hover:bg-stone-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs bg-stone-900 hover:bg-stone-800 text-amber-300 font-black rounded-xl shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  <PackageCheck className="w-4 h-4 text-emerald-400" />
                  <span>Add Stock & Save Bill</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FLEXIBLE CUSTOM STOCK ADJUST MODAL (ANY QTY & UNIT) */}
      {adjustingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-stone-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-auto">
            <div className="bg-stone-950 text-white px-5 py-3.5 flex items-center justify-between border-b border-stone-800">
              <div>
                <h3 className="text-sm font-black text-amber-300">Adjust Stock: {adjustingItem.materialName}</h3>
                <p className="text-[10px] text-stone-400">
                  Current Stock: <strong className="text-white">{formatStockQuantity(adjustingItem).primary}</strong> {formatStockQuantity(adjustingItem).secondary || ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustingItem(null)}
                className="text-stone-400 hover:text-white text-base font-bold w-7 h-7 flex items-center justify-center rounded-xl hover:bg-stone-800 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAdjustSubmit} className="p-4 sm:p-5 space-y-3.5">
              {/* Mode Toggle */}
              <div className="grid grid-cols-2 gap-2 bg-stone-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setAdjustForm(prev => ({ ...prev, mode: 'add' }))}
                  className={`py-2 rounded-lg text-xs font-extrabold cursor-pointer transition-all ${
                    adjustForm.mode === 'add' ? 'bg-emerald-600 text-white shadow-xs' : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  ➕ Add Stock
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustForm(prev => ({ ...prev, mode: 'reduce' }))}
                  className={`py-2 rounded-lg text-xs font-extrabold cursor-pointer transition-all ${
                    adjustForm.mode === 'reduce' ? 'bg-rose-600 text-white shadow-xs' : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  ➖ Reduce / Minus
                </button>
              </div>

              {/* Free Quantity + Unit */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">
                    Quantity *
                  </label>
                  <input
                    type="number"
                    required
                    step="any"
                    min="0.0001"
                    autoFocus
                    value={adjustForm.quantity}
                    onChange={(e) => setAdjustForm(prev => ({ ...prev, quantity: e.target.value }))}
                    placeholder="e.g. 0.5, 250, 5"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-black bg-stone-50 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">
                    Unit
                  </label>
                  <select
                    value={adjustForm.unit}
                    onChange={(e) => handleAdjustUnitChange(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-bold bg-stone-50"
                  >
                    {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>

              {/* Live Conversion Preview */}
              {adjustConvertedDelta !== 0 && (
                <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl text-xs flex items-center justify-between">
                  <span className="text-amber-900 font-semibold">
                    {adjustForm.mode === 'add' ? 'Add' : 'Minus'}: <strong>{Math.abs(adjustConvertedDelta)} {adjustingItem.unit}</strong>
                  </span>
                  <span className="font-black text-stone-900">
                    New Stock: {Math.round(((Number(adjustingItem.currentStock) || 0) + adjustConvertedDelta) * 100) / 100} {adjustingItem.unit}
                  </span>
                </div>
              )}

              {/* Rate + Purchase History toggle when adding */}
              {adjustForm.mode === 'add' && (
                <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">
                      Rate (₹ per {adjustForm.unit})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={adjustForm.ratePerUnit}
                      onChange={(e) => setAdjustForm(prev => ({ ...prev, ratePerUnit: e.target.value }))}
                      placeholder="Purana rate auto-filled"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg text-xs font-bold bg-white"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[11px] font-bold text-emerald-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adjustForm.recordAsPurchase}
                      onChange={(e) => setAdjustForm(prev => ({ ...prev, recordAsPurchase: e.target.checked }))}
                      className="w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer"
                    />
                    <span>Kharide hue stock (Purchase History) me bhi add karein</span>
                  </label>
                  {adjustForm.recordAsPurchase && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="text-[10px] font-extrabold text-stone-500 uppercase">Payment:</span>
                      <button
                        type="button"
                        onClick={() => setAdjustForm(prev => ({ ...prev, paymentMode: 'Cash' }))}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer transition ${
                          adjustForm.paymentMode === 'Cash'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-stone-600 border-stone-300'
                        }`}
                      >
                        💵 Cash (Galla)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjustForm(prev => ({ ...prev, paymentMode: 'Online' }))}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer transition ${
                          adjustForm.paymentMode === 'Online'
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-stone-600 border-stone-300'
                        }`}
                      >
                        📱 UPI / Online
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Wastage / Loss toggle & reason presets when reducing */}
              {adjustForm.mode === 'reduce' && (
                <div className="p-3 bg-rose-50/70 border border-rose-200 rounded-xl space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Spoiled / Kharab', isWastage: true },
                      { label: 'Expired', isWastage: true },
                      { label: 'Spillage / Damaged', isWastage: true },
                      { label: 'Count Correction', isWastage: false }
                    ].map(preset => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setAdjustForm(prev => ({
                          ...prev,
                          reason: preset.label,
                          recordAsWastage: preset.isWastage,
                          note: preset.label
                        }))}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                          adjustForm.reason === preset.label
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-stone-700 border-stone-200 hover:bg-rose-100/60'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-start gap-2 text-[11px] font-bold text-rose-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adjustForm.recordAsWastage}
                      onChange={(e) => setAdjustForm(prev => ({ ...prev, recordAsWastage: e.target.checked }))}
                      className="w-3.5 h-3.5 mt-0.5 rounded text-rose-600 cursor-pointer"
                    />
                    <span>
                      Wastage / Kharab Maal me add karein
                      {adjustConvertedDelta < 0 && Number(adjustingItem.unitCost) > 0 && (
                        <span className="ml-1 text-rose-700 font-black">
                          (~₹{Math.round(Math.abs(adjustConvertedDelta) * Number(adjustingItem.unitCost) * 100) / 100} loss)
                        </span>
                      )}
                    </span>
                  </label>
                  <p className="text-[10px] text-rose-700 font-medium leading-snug">
                    {adjustForm.recordAsWastage
                      ? 'Ye entry P&L Dashboard → "Kharab Maal / Wastage" aur Bills & Expenses → "Wastage" me dikhegi.'
                      : 'Sirf stock count adjust hoga (Dashboard wastage loss me add nahi hoga).'}
                  </p>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-extrabold text-stone-700 uppercase mb-1">Note / Reason (Optional)</label>
                <input
                  type="text"
                  value={adjustForm.note}
                  onChange={(e) => setAdjustForm(prev => ({ ...prev, note: e.target.value }))}
                  placeholder={adjustForm.mode === 'add' ? 'e.g. Mandi se liya' : 'e.g. Kharab ho gaye / Expired'}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs bg-stone-50"
                />
              </div>

              <div className="pt-2 border-t border-stone-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustingItem(null)}
                  className="px-4 py-2 text-xs text-stone-600 font-bold hover:bg-stone-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 text-xs text-white font-black rounded-xl shadow-md cursor-pointer ${
                    adjustForm.mode === 'add' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {adjustForm.mode === 'add' ? 'Save Added Stock ✓' : 'Save Reduced Stock ✓'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK / SUPPLIER BILL IMPORT MODAL */}
      <BulkPurchaseImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        inventoryItems={inventoryItems}
        onImportBatch={(entries) => {
          if (onAddBatchProcurement) {
            onAddBatchProcurement(entries);
          } else if (onAddProcurement) {
            entries.forEach((entry) => onAddProcurement(entry));
          }
          setActiveSubTab('purchases');
        }}
      />

    </div>
  );
}
