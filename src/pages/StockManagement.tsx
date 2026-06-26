import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Boxes, LayoutDashboard, PackagePlus, ScanLine, Send, User, Users, X, Trash2 } from "lucide-react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { toast } from "sonner";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";
import {
  addStock,
  createStockItem,
  distributeStockToClass,
  distributeStockToStudent,
  deleteStockItem,
  fetchStudentCountByClass,
  findStudentByBarcode,
  subscribeStockItems,
  subscribeStockTransactions,
  type StockItem,
  type StockTransaction,
  type StockUnit,
  type StudentLookup,
} from "@/lib/stockService";
import { playScanDuplicateSound, playScanSuccessSound } from "@/lib/audioUtils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type ScanStatus = "idle" | "scanning" | "unsupported";

declare global {
  interface Window {
    BarcodeDetector?: {
      getSupportedFormats?: () => Promise<string[]>;
      new (options?: { formats?: string[] }): {
        detect(image: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
      };
    };
  }
}

const STOCK_UNITS: StockUnit[] = ["pcs", "sets", "books", "pairs", "kg"];

const NEW_ITEM_DEFAULT = {
  name: "",
  category: "",
  unit: "pcs" as StockUnit,
  openingStock: 0,
  hasSubCategories: false,
  subCategories: [] as { id: string; name: string; openingStock: number }[],
};

const STOCK_TAB_ITEMS = [
  {
    value: "dashboard",
    title: "Dashboard",
    description: "Overview and stock activity",
    icon: LayoutDashboard,
    iconClass: "bg-amber-100 text-amber-600",
  },
  {
    value: "create",
    title: "Create Stock",
    description: "Create new inventory items",
    icon: PackagePlus,
    iconClass: "bg-pink-100 text-pink-600",
  },
  {
    value: "add",
    title: "Add Stock",
    description: "Increase item quantity",
    icon: Boxes,
    iconClass: "bg-emerald-100 text-emerald-600",
  },
  {
    value: "bulk",
    title: "Bulk Class",
    description: "Issue by selected class",
    icon: Users,
    iconClass: "bg-blue-100 text-blue-600",
  },
  {
    value: "individual",
    title: "Individual + Scan",
    description: "Scan code and issue to one student",
    icon: User,
    iconClass: "bg-violet-100 text-violet-600",
  },
] as const;

type StockTab = (typeof STOCK_TAB_ITEMS)[number]["value"];

function isStockTab(value: string | null): value is StockTab {
  if (!value) return false;
  return STOCK_TAB_ITEMS.some((item) => item.value === value);
}

const StockManagement = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [activeTab, setActiveTab] = useState<StockTab>(() => {
    const tab = searchParams.get("tab");
    return isStockTab(tab) ? tab : "dashboard";
  });

  const [newItem, setNewItem] = useState(NEW_ITEM_DEFAULT);
  const [createSaving, setCreateSaving] = useState(false);

  const [addStockForm, setAddStockForm] = useState({ itemId: "", subCategoryId: "", quantity: 0, remarks: "" });
  const [addSaving, setAddSaving] = useState(false);

  const [bulkForm, setBulkForm] = useState({
    itemId: "",
    subCategoryId: "",
    classApplyingFor: CLASS_OPTIONS[0] || "",
    quantityPerStudent: 1,
    remarks: "",
  });
  const [bulkStudentCount, setBulkStudentCount] = useState(0);
  const [bulkSaving, setBulkSaving] = useState(false);

  const [individualForm, setIndividualForm] = useState({ itemId: "", subCategoryId: "", quantity: 1, remarks: "" });
  const [scannedStudents, setScannedStudents] = useState<StudentLookup[]>([]);
  const [individualSaving, setIndividualSaving] = useState(false);

  const [scanStatus, setScanStatus] = useState<ScanStatus>("idle");
  const [cameraError, setCameraError] = useState<string>("");
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState<string>("environment");
  const [cameraLoading, setCameraLoading] = useState(false);

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ code: string; timestamp: number } | null>(null);
  const scannedStudentKeysRef = useRef<Set<string>>(new Set());
  const scanCooldownMs = 1500; // 1.5 second cooldown between same barcode scans

  const activeItems = useMemo(() => stockItems.filter((item) => item.isActive), [stockItems]);
  const [isFetchingData, setIsFetchingData] = useState(true);

  useEffect(() => {
    let u1_done = false;
    let u2_done = false;
    const checkDone = () => { if (u1_done && u2_done) setIsFetchingData(false); };

    const unsubItems = subscribeStockItems((d) => { setStockItems(d); u1_done = true; checkDone(); });
    const unsubTransactions = subscribeStockTransactions((rows) => { setTransactions(rows.slice(0, 20)); u2_done = true; checkDone(); });

    return () => {
      unsubItems();
      unsubTransactions();
    };
  }, []);

  useEffect(() => {
    if (!bulkForm.classApplyingFor) return;

    fetchStudentCountByClass(bulkForm.classApplyingFor)
      .then(setBulkStudentCount)
      .catch(() => setBulkStudentCount(0));
  }, [bulkForm.classApplyingFor]);

  useEffect(() => {
    if (!addStockForm.itemId && activeItems[0]) {
      setAddStockForm((prev) => ({ ...prev, itemId: activeItems[0].id }));
    }
    if (!bulkForm.itemId && activeItems[0]) {
      setBulkForm((prev) => ({ ...prev, itemId: activeItems[0].id }));
    }
    if (!individualForm.itemId && activeItems[0]) {
      setIndividualForm((prev) => ({ ...prev, itemId: activeItems[0].id }));
    }
  }, [activeItems, addStockForm.itemId, bulkForm.itemId, individualForm.itemId]);

  useEffect(() => {
    return () => {
      stopScanning();
    };
  }, []);

  useEffect(() => {
    void loadCameraDevices();
  }, []);

  useEffect(() => {
    const tab = searchParams.get("tab");
    const nextTab: StockTab = isStockTab(tab) ? tab : "dashboard";
    setActiveTab((prev) => (prev === nextTab ? prev : nextTab));
  }, [searchParams]);

  function handleTabChange(value: string) {
    if (!isStockTab(value)) return;
    setActiveTab(value);

    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", value);
    setSearchParams(nextParams, { replace: true });
  }

  const requiredBulkQuantity = bulkStudentCount * Math.max(1, Math.floor(bulkForm.quantityPerStudent || 0));
  const totalUnitsInStock = useMemo(
    () => activeItems.reduce((total, item) => total + item.currentStock, 0),
    [activeItems],
  );


  function formatTransactionType(type: StockTransaction["type"]) {
    if (type === "stock_in") return "Stock In";
    if (type === "distribution_bulk") return "Bulk Distribution";
    return "Individual Distribution";
  }

  function stopScanning() {
    if (html5QrCodeRef.current) {
      if (html5QrCodeRef.current.isScanning) {
        html5QrCodeRef.current.stop().catch(console.error);
      }
      html5QrCodeRef.current.clear();
      html5QrCodeRef.current = null;
    }

    lastScannedRef.current = null;
    setScanStatus("idle");
  }

  async function loadCameraDevices() {
    if (!("mediaDevices" in navigator) || !navigator.mediaDevices.enumerateDevices) {
      return;
    }

    setCameraLoading(true);
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter(
        (device) => device.kind === "videoinput" && device.deviceId.trim() !== "",
      );
      setCameraDevices(videoDevices);

      if (
        videoDevices.length > 0 &&
        !["environment", "user"].includes(selectedCamera) &&
        !videoDevices.some((device) => device.deviceId === selectedCamera)
      ) {
        setSelectedCamera(videoDevices[0].deviceId);
      }
    } finally {
      setCameraLoading(false);
    }
  }

  async function tryResolveStudent(code: string) {
    const normalizedCode = code.trim();
    if (!normalizedCode) return;

    const now = Date.now();
    
    // Prevent rapid duplicate barcode scans (same code within cooldown period)
    if (lastScannedRef.current) {
      if (lastScannedRef.current.code === normalizedCode && (now - lastScannedRef.current.timestamp) < scanCooldownMs) {
        // Ignore duplicate scan within cooldown window
        return;
      }
    }

    lastScannedRef.current = { code: normalizedCode, timestamp: now };

    const student = await findStudentByBarcode(normalizedCode);
    if (!student) {
      toast.error("Student not found");
      return;
    }

    const studentKey = (student.registrationNumber || student.admissionNumber || student.id).trim();
    if (!studentKey) {
      toast.error("Student code is missing");
      return;
    }

    // Strict duplicate block for this scan batch.
    if (scannedStudentKeysRef.current.has(studentKey)) {
      playScanDuplicateSound();
      toast.warning(`${student.studentFullName} already scanned`);
      return;
    }

    scannedStudentKeysRef.current.add(studentKey);

    // Play success sound on successful scan
    playScanSuccessSound();

    // Add to scanned students list
    setScannedStudents((prev) => [...prev, student]);
    toast.success(`✓ ${student.studentFullName} added to distribution list`);
  }

  function getCameraErrorMessage(error: unknown) {
    if (error instanceof Error) {
      if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
        return "Camera permission denied. Please allow camera access and retry.";
      }
      if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
        return "No camera device found on this system.";
      }
      if (error.name === "NotReadableError" || error.name === "TrackStartError") {
        return "Camera is busy in another app. Close other camera apps and retry.";
      }
      if (error.name === "SecurityError") {
        return "Secure context required. Open this app on localhost or HTTPS to use camera.";
      }
    }

    return "Unable to start camera. Check browser permissions and retry.";
  }

  async function startScanning() {
    if (!("mediaDevices" in navigator) || !navigator.mediaDevices.getUserMedia) {
      setScanStatus("unsupported");
      setCameraError("Camera API not available in this browser/device.");
      return;
    }

    if (!document.getElementById("stock-scanner-reader")) {
      setCameraError("Scanner container is not ready yet. Please retry.");
      return;
    }

    stopScanning();
    setCameraError("");
    setScanStatus("scanning");

    try {
      await loadCameraDevices();

      const html5QrCode = new Html5Qrcode("stock-scanner-reader");
      html5QrCodeRef.current = html5QrCode;

      await html5QrCode.start(
        selectedCamera === "environment" ? { facingMode: "environment" } : selectedCamera,
        {
          fps: 15,
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.CODE_93,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.ITF,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
          ],
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true
          }
        },
        (decodedText) => {
          void tryResolveStudent(decodedText);
        },
        (errorMessage) => {
          // ignore parse errors
        }
      );
    } catch (error) {
      stopScanning();
      setScanStatus("idle");
      setCameraError(getCameraErrorMessage(error));
    }
  }

  async function handleCreateStock() {
    if (!newItem.name.trim()) {
      toast.error("Stock name is required");
      return;
    }

    setCreateSaving(true);
    try {
      await createStockItem(newItem);
      toast.success("Stock item created");
      setNewItem(NEW_ITEM_DEFAULT);
    } catch {
      toast.error("Failed to create stock item");
    } finally {
      setCreateSaving(false);
    }
  }

  async function handleAddStock() {
    if (!addStockForm.itemId) {
      toast.error("Select stock item");
      return;
    }

    setAddSaving(true);
    try {
      await addStock({
        itemId: addStockForm.itemId,
        subCategoryId: addStockForm.subCategoryId,
        quantity: addStockForm.quantity,
        remarks: addStockForm.remarks,
      });
      toast.success("Stock added successfully");
      setAddStockForm((prev) => ({ ...prev, quantity: 0, remarks: "" }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to add stock";
      toast.error(message);
    } finally {
      setAddSaving(false);
    }
  }

  async function handleDeleteStock(itemId: string, itemName: string) {
    if (!window.confirm(`Are you sure you want to delete "${itemName}"?`)) return;
    try {
      await deleteStockItem(itemId);
      toast.success(`"${itemName}" deleted`);
    } catch (err) {
      toast.error("Failed to delete stock item");
    }
  }

  async function handleBulkDistribution() {
    if (!bulkForm.itemId) {
      toast.error("Select stock item");
      return;
    }

    setBulkSaving(true);
    try {
      const result = await distributeStockToClass({
        itemId: bulkForm.itemId,
        subCategoryId: bulkForm.subCategoryId,
        classApplyingFor: bulkForm.classApplyingFor,
        quantityPerStudent: bulkForm.quantityPerStudent,
        remarks: bulkForm.remarks,
      });
      toast.success(`Distributed ${result.totalIssued} units to ${result.recipientsCount} students`);
      setBulkForm((prev) => ({ ...prev, remarks: "" }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Bulk distribution failed";
      toast.error(message);
    } finally {
      setBulkSaving(false);
    }
  }

  async function handleIndividualDistribution() {
    if (!individualForm.itemId) {
      toast.error("Select stock item");
      return;
    }
    if (scannedStudents.length === 0) {
      toast.error("Please scan at least one student barcode");
      return;
    }

    setIndividualSaving(true);
    try {
      let successCount = 0;
      
      for (const student of scannedStudents) {
        try {
          await distributeStockToStudent({
            itemId: individualForm.itemId,
            subCategoryId: individualForm.subCategoryId,
            quantity: individualForm.quantity,
            student: student,
            remarks: individualForm.remarks,
          });
          successCount++;
        } catch (error) {
          console.error(`Failed to distribute to ${student.studentFullName}:`, error);
        }
      }

      toast.success(`✓ Distributed to ${successCount} student${successCount !== 1 ? "s" : ""}`);
      setIndividualForm((prev) => ({ ...prev, remarks: "", quantity: 1 }));
      setScannedStudents([]);
      scannedStudentKeysRef.current.clear();
      lastScannedRef.current = null;
      stopScanning();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Individual distribution failed";
      toast.error(message);
    } finally {
      setIndividualSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-white border-b border-slate-200">
        <div className="p-6">
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight">📦 Stock Maintenance</h1>
          <p className="text-sm text-slate-600 mt-1">
            Create stock items, add inventory, and distribute to classes or individual students.
          </p>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {activeTab === "create" && (
          <Card className="border-0 shadow-lg ring-1 ring-slate-200">
            <CardHeader className="bg-gradient-to-r from-pink-50 to-pink-50/50 border-b border-pink-200 pb-4">
              <CardTitle className="flex items-center gap-2 text-lg">
                <PackagePlus className="h-5 w-5 text-pink-600" />
                Create New Stock Item
              </CardTitle>
              <p className="text-sm text-slate-600 font-normal mt-1">Add a new inventory item to your stock</p>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-6">
              <div className="space-y-2">
                <Label className="text-sm font-semibold text-slate-700">Item Name *</Label>
                <Input
                  value={newItem.name}
                  onChange={(e) => setNewItem((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g., Notebook, Belt, Uniform Set"
                  className="h-10 rounded-lg border-slate-300 focus:ring-pink-500 focus:border-pink-500"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold text-slate-700">Category</Label>
                <Input
                  value={newItem.category}
                  onChange={(e) => setNewItem((prev) => ({ ...prev, category: e.target.value }))}
                  placeholder="e.g., Stationery, Uniform, Accessories"
                  className="h-10 rounded-lg border-slate-300 focus:ring-pink-500 focus:border-pink-500"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold text-slate-700">Unit of Measurement</Label>
                <Select
                  value={newItem.unit}
                  onValueChange={(value) => setNewItem((prev) => ({ ...prev, unit: value as StockUnit }))}
                >
                  <SelectTrigger className="h-10 rounded-lg border-slate-300">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STOCK_UNITS.map((unit) => (
                      <SelectItem key={unit} value={unit}>{unit}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="md:col-span-2 space-y-4 border-t border-slate-200 pt-4 mt-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="hasSubCategories"
                    checked={newItem.hasSubCategories}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setNewItem(prev => ({
                        ...prev,
                        hasSubCategories: checked,
                        openingStock: checked ? 0 : prev.openingStock,
                        subCategories: checked && prev.subCategories.length === 0 
                          ? [{ id: crypto.randomUUID(), name: "", openingStock: 0 }] 
                          : prev.subCategories
                      }));
                    }}
                    className="w-4 h-4 rounded border-slate-300 text-pink-600 focus:ring-pink-500"
                  />
                  <Label htmlFor="hasSubCategories" className="text-sm font-semibold text-slate-700">
                    Has Sub-Categories (e.g. Four Ruled, Two Ruled)
                  </Label>
                </div>

                {!newItem.hasSubCategories ? (
                  <div className="space-y-2 max-w-sm">
                    <Label className="text-sm font-semibold text-slate-700">Opening Stock Quantity</Label>
                    <Input
                      type="number"
                      min={0}
                      value={newItem.openingStock}
                      onChange={(e) => setNewItem((prev) => ({ ...prev, openingStock: Number(e.target.value) || 0 }))}
                      className="h-10 rounded-lg border-slate-300 focus:ring-pink-500 focus:border-pink-500"
                    />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <Label className="text-sm font-semibold text-slate-700">Sub-Categories</Label>
                    {newItem.subCategories.map((sc, index) => (
                      <div key={sc.id} className="flex items-center gap-3">
                        <Input
                          placeholder="Sub-category name (e.g. Four Ruled)"
                          value={sc.name}
                          onChange={(e) => {
                            const newSc = [...newItem.subCategories];
                            newSc[index].name = e.target.value;
                            setNewItem(prev => ({ ...prev, subCategories: newSc }));
                          }}
                          className="flex-1 h-10 rounded-lg border-slate-300"
                        />
                        <div className="w-32">
                          <Input
                            type="number"
                            min={0}
                            placeholder="Stock"
                            value={sc.openingStock}
                            onChange={(e) => {
                              const newSc = [...newItem.subCategories];
                              newSc[index].openingStock = Number(e.target.value) || 0;
                              setNewItem(prev => ({ ...prev, subCategories: newSc }));
                            }}
                            className="h-10 rounded-lg border-slate-300"
                          />
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            const newSc = newItem.subCategories.filter((_, i) => i !== index);
                            setNewItem(prev => ({ ...prev, subCategories: newSc }));
                          }}
                          className="h-10 w-10 text-red-500 hover:text-red-700 hover:bg-red-50"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="outline"
                      onClick={() => {
                        setNewItem(prev => ({
                          ...prev,
                          subCategories: [...prev.subCategories, { id: crypto.randomUUID(), name: "", openingStock: 0 }]
                        }));
                      }}
                      className="h-9 text-sm"
                    >
                      + Add Sub-Category
                    </Button>
                  </div>
                )}
              </div>

              <div className="md:col-span-2">
                <Button 
                  onClick={handleCreateStock} 
                  disabled={createSaving}
                  className="h-10 rounded-lg bg-gradient-to-r from-pink-600 to-pink-700 hover:from-pink-700 hover:to-pink-800 text-white font-semibold shadow-md w-full md:w-auto"
                >
                  {createSaving ? "Creating..." : "Create Stock Item"}
                </Button>
              </div>
            </CardContent>
          </Card>
      )}

      {activeTab === "dashboard" && (
        <div className="space-y-6">
          {/* Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Active Items</p>
                  <p className="text-4xl font-bold text-amber-700 mt-2">{activeItems.length}</p>
                  <p className="text-xs text-slate-600 mt-2">Inventory products currently in use</p>
                </div>
                <div className="text-4xl opacity-20">📦</div>
              </div>
            </div>

            <div className="bg-gradient-to-br from-emerald-50 to-green-50 border border-emerald-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Total Units</p>
                  <p className="text-4xl font-bold text-emerald-700 mt-2">{totalUnitsInStock}</p>
                  <p className="text-xs text-slate-600 mt-2">Combined quantity across all items</p>
                </div>
                <div className="text-4xl opacity-20">📊</div>
              </div>
            </div>
          </div>

          {/* Stock List and Quick Actions */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* Stock List Cards */}
            <div className="xl:col-span-2 space-y-3">
              <Card className="border-0 shadow-lg ring-1 ring-slate-200">
                <CardHeader className="bg-gradient-to-r from-blue-50 to-blue-50/50 border-b border-blue-200 pb-4">
                  <CardTitle className="text-base font-semibold text-slate-900">Stock Inventory</CardTitle>
                </CardHeader>
                <CardContent className="pt-4">
                  {isFetchingData ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Skeleton className="h-32 w-full rounded-xl" />
                      <Skeleton className="h-32 w-full rounded-xl" />
                      <Skeleton className="h-32 w-full rounded-xl" />
                      <Skeleton className="h-32 w-full rounded-xl" />
                    </div>
                  ) : activeItems.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">No stock items found. Create your first stock item.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {activeItems.map((item) => {
                        const stockPercentage = item.currentStock > 0 ? Math.min(100, Math.max(10, (item.currentStock * 10) % 100)) : 10;
                        const statusColor = item.currentStock === 0 ? "red" : item.currentStock < 10 ? "orange" : "green";
                        
                        return (
                          <div
                            key={item.id}
                            className={`relative group rounded-xl border-2 p-4 shadow-sm hover:shadow-lg transition-all cursor-pointer ${
                              statusColor === "red"
                                ? "border-red-200 bg-gradient-to-br from-red-50 to-red-50/50"
                                : statusColor === "orange"
                                  ? "border-orange-200 bg-gradient-to-br from-orange-50 to-orange-50/50"
                                  : "border-emerald-200 bg-gradient-to-br from-emerald-50 to-emerald-50/50"
                            }`}
                          >
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteStock(item.id, item.name);
                              }}
                              className="absolute top-2 right-2 h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                            <div className="space-y-3">
                              <div>
                                <p className="text-sm font-bold text-slate-900">{item.name}</p>
                                <div className="flex flex-col gap-1 mt-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-slate-600">
                                      {item.category || "General"}
                                    </span>
                                  </div>
                                  {item.hasSubCategories && item.subCategories && item.subCategories.length > 0 && (
                                    <div className="mt-2 space-y-1">
                                      {item.subCategories.map(sc => (
                                        <div key={sc.id} className="flex justify-between items-center text-xs text-slate-600 bg-white/60 px-2 py-1 rounded border border-slate-100">
                                          <span>{sc.name}</span>
                                          <span className="font-semibold">{sc.currentStock}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Stock Level Bar */}
                              <div className="space-y-1">
                                <div className="flex justify-between items-center">
                                  <span className="text-xs font-semibold text-slate-700">Stock Level</span>
                                  <span className={`text-lg font-bold ${
                                    statusColor === "red"
                                      ? "text-red-700"
                                      : statusColor === "orange"
                                        ? "text-orange-700"
                                        : "text-emerald-700"
                                  }`}>
                                    {item.currentStock}
                                  </span>
                                </div>
                                <div className="w-full bg-slate-200 rounded-full h-2">
                                  <div
                                    className={`h-2 rounded-full transition-all ${
                                      statusColor === "red"
                                        ? "bg-red-500"
                                        : statusColor === "orange"
                                          ? "bg-orange-500"
                                          : "bg-emerald-500"
                                    }`}
                                    style={{ width: `${stockPercentage}%` }}
                                  />
                                </div>
                              </div>

                              {/* Unit Badge */}
                              <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                                <span className="inline-block px-2 py-1 bg-slate-200 text-slate-700 text-xs font-semibold rounded">
                                  {item.unit}
                                </span>
                                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                                  statusColor === "red"
                                    ? "bg-red-100 text-red-700"
                                    : statusColor === "orange"
                                      ? "bg-orange-100 text-orange-700"
                                      : "bg-emerald-100 text-emerald-700"
                                }`}>
                                  {statusColor === "red" ? "Out" : statusColor === "orange" ? "Low" : "In Stock"}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Quick Actions Card */}
            <div>
              <Card className="border-0 shadow-lg ring-1 ring-slate-200 sticky top-24">
                <CardHeader className="bg-gradient-to-r from-violet-50 to-violet-50/50 border-b border-violet-200 pb-4">
                  <CardTitle className="text-base font-semibold text-slate-900">Quick Actions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 pt-4">
                  {[
                    { tab: "create", label: "➕ Create Stock", desc: "New inventory item" },
                    { tab: "add", label: "📥 Add Inward", desc: "Increase quantity" },
                    { tab: "bulk", label: "👥 Bulk Issue", desc: "By class" },
                    { tab: "individual", label: "👤 Individual", desc: "By student" },
                  ].map(({ tab, label, desc }) => (
                    <button
                      key={tab}
                      onClick={() => handleTabChange(tab)}
                      className="w-full text-left px-3 py-2.5 rounded-lg bg-slate-50 hover:bg-violet-100 border border-slate-200 hover:border-violet-300 transition-colors"
                    >
                      <p className="text-sm font-semibold text-slate-900">{label}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{desc}</p>
                    </button>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Recent Transactions */}
          <Card className="border-0 shadow-lg ring-1 ring-slate-200">
            <CardHeader className="bg-gradient-to-r from-indigo-50 to-indigo-50/50 border-b border-indigo-200 pb-4">
              <CardTitle className="text-base font-semibold text-slate-900">📋 Recent Activity</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              {isFetchingData ? (
                <div className="space-y-2">
                  <Skeleton className="h-16 w-full rounded-lg" />
                  <Skeleton className="h-16 w-full rounded-lg" />
                  <Skeleton className="h-16 w-full rounded-lg" />
                </div>
              ) : transactions.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">No stock activity yet.</p>
              ) : (
                <div className="space-y-2">
                  {transactions.slice(0, 8).map((row) => (
                    <div key={row.id} className="rounded-lg border border-slate-200 bg-gradient-to-r from-slate-50 to-slate-50/50 px-4 py-3 hover:shadow-sm transition-shadow">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-slate-900 text-sm truncate">{row.itemName}</p>
                          <p className="text-xs text-slate-600 mt-1">
                            <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium mr-2 ${
                              row.type === "stock_in"
                                ? "bg-emerald-100 text-emerald-700"
                                : row.type === "distribution_bulk"
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-violet-100 text-violet-700"
                            }`}>
                              {formatTransactionType(row.type)}
                            </span>
                            Qty: {row.quantity}
                          </p>
                        </div>
                        <div className="text-right text-xs text-slate-600">
                          {row.classApplyingFor && <p>Class: {row.classApplyingFor}</p>}
                          {row.studentName && <p>{row.studentName}</p>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "add" && (
          <Card className="border-0 shadow-lg ring-1 ring-slate-200">
            <CardHeader className="bg-gradient-to-r from-emerald-50 to-emerald-50/50 border-b border-emerald-200 pb-4">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Boxes className="h-5 w-5 text-emerald-600" />
                Add Stock Quantity
              </CardTitle>
              <p className="text-sm text-slate-600 font-normal mt-1">Increase the quantity of an existing stock item</p>
            </CardHeader>
            <CardContent className="space-y-5 pt-6 max-w-2xl">
              <div className="space-y-2">
                <Label className="text-sm font-semibold text-slate-700">Select Stock Item</Label>
                <Select
                  value={addStockForm.itemId}
                  onValueChange={(value) => setAddStockForm((prev) => ({ ...prev, itemId: value }))}
                >
                  <SelectTrigger className="h-10 rounded-lg border-slate-300">
                    <SelectValue placeholder="Select stock item" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeItems.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name} ({item.currentStock} {item.unit})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {(() => {
                  const selectedItem = activeItems.find(i => i.id === addStockForm.itemId);
                  if (selectedItem?.hasSubCategories) {
                    return (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold text-slate-700">Sub-Category *</Label>
                        <Select
                          value={addStockForm.subCategoryId}
                          onValueChange={(val) => setAddStockForm(prev => ({ ...prev, subCategoryId: val }))}
                        >
                          <SelectTrigger className="h-10 rounded-lg border-slate-300">
                            <SelectValue placeholder="Select sub-category" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedItem.subCategories?.map(sc => (
                              <SelectItem key={sc.id} value={sc.id}>
                                {sc.name} (Stock: {sc.currentStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }
                  return null;
                })()}
                
                {(() => {
                  const selectedItem = activeItems.find(i => i.id === addStockForm.itemId);
                  if (selectedItem?.hasSubCategories) {
                    return (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold text-slate-700">Sub-Category *</Label>
                        <Select
                          value={addStockForm.subCategoryId}
                          onValueChange={(val) => setAddStockForm(prev => ({ ...prev, subCategoryId: val }))}
                        >
                          <SelectTrigger className="h-10 rounded-lg border-slate-300">
                            <SelectValue placeholder="Select sub-category" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedItem.subCategories?.map(sc => (
                              <SelectItem key={sc.id} value={sc.id}>
                                {sc.name} (Stock: {sc.currentStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }
                  return null;
                })()}
                
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Quantity to Add</Label>
                <Input
                  type="number"
                  min={1}
                  value={addStockForm.quantity}
                  onChange={(e) => setAddStockForm((prev) => ({ ...prev, quantity: Number(e.target.value) || 0 }))}
                  placeholder="Enter quantity"
                  className="h-10 rounded-lg border-slate-300 focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold text-slate-700">Remarks (Optional)</Label>
                <Textarea
                  value={addStockForm.remarks}
                  onChange={(e) => setAddStockForm((prev) => ({ ...prev, remarks: e.target.value }))}
                  placeholder="e.g., Supplier invoice: INV-2026-001, Purchase date: 19-03-2026"
                  className="rounded-lg border-slate-300 focus:ring-emerald-500 focus:border-emerald-500 min-h-20"
                />
              </div>

              <Button 
                onClick={handleAddStock} 
                disabled={addSaving}
                className="h-10 rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-semibold shadow-md w-full md:w-auto"
              >
                {addSaving ? "Adding..." : "Add Stock"}
              </Button>
            </CardContent>
          </Card>
      )}

      {activeTab === "bulk" && (
          <Card className="border-0 shadow-lg ring-1 ring-slate-200">
            <CardHeader className="bg-gradient-to-r from-blue-50 to-blue-50/50 border-b border-blue-200 pb-4">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Users className="h-5 w-5 text-blue-600" />
                Distribute Stock by Class (Bulk)
              </CardTitle>
              <p className="text-sm text-slate-600 font-normal mt-1">Issue stock items to all students in a class</p>
            </CardHeader>
            <CardContent className="space-y-5 pt-6 max-w-3xl">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Select Stock Item</Label>
                  <Select
                    value={bulkForm.itemId}
                    onValueChange={(value) => setBulkForm((prev) => ({ ...prev, itemId: value }))}
                  >
                    <SelectTrigger className="h-10 rounded-lg border-slate-300">
                      <SelectValue placeholder="Select stock item" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeItems.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name} ({item.currentStock} {item.unit})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {(() => {
                  const selectedItem = activeItems.find(i => i.id === bulkForm.itemId);
                  if (selectedItem?.hasSubCategories) {
                    return (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold text-slate-700">Sub-Category *</Label>
                        <Select
                          value={bulkForm.subCategoryId}
                          onValueChange={(val) => setBulkForm(prev => ({ ...prev, subCategoryId: val }))}
                        >
                          <SelectTrigger className="h-10 rounded-lg border-slate-300">
                            <SelectValue placeholder="Select sub-category" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedItem.subCategories?.map(sc => (
                              <SelectItem key={sc.id} value={sc.id}>
                                {sc.name} (Stock: {sc.currentStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }
                  return null;
                })()}
                
                {(() => {
                  const selectedItem = activeItems.find(i => i.id === bulkForm.itemId);
                  if (selectedItem?.hasSubCategories) {
                    return (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold text-slate-700">Sub-Category *</Label>
                        <Select
                          value={bulkForm.subCategoryId}
                          onValueChange={(val) => setBulkForm(prev => ({ ...prev, subCategoryId: val }))}
                        >
                          <SelectTrigger className="h-10 rounded-lg border-slate-300">
                            <SelectValue placeholder="Select sub-category" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedItem.subCategories?.map(sc => (
                              <SelectItem key={sc.id} value={sc.id}>
                                {sc.name} (Stock: {sc.currentStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }
                  return null;
                })()}
                
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Select Class</Label>
                  <Select
                    value={bulkForm.classApplyingFor}
                    onValueChange={(value) => setBulkForm((prev) => ({ ...prev, classApplyingFor: value }))}
                  >
                    <SelectTrigger className="h-10 rounded-lg border-slate-300">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CLASS_OPTIONS.map((className) => (
                        <SelectItem key={className} value={className}>{className}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Quantity Per Student</Label>
                  <Input
                    type="number"
                    min={1}
                    value={bulkForm.quantityPerStudent}
                    onChange={(e) => setBulkForm((prev) => ({ ...prev, quantityPerStudent: Number(e.target.value) || 0 }))}
                    placeholder="e.g., 1"
                    className="h-10 rounded-lg border-slate-300 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Class Strength</Label>
                  <Input 
                    value={String(bulkStudentCount)} 
                    readOnly
                    className="h-10 rounded-lg border-slate-300 bg-slate-50 font-semibold"
                  />
                </div>
              </div>

              <div className="rounded-xl border-2 border-blue-200 bg-gradient-to-r from-blue-50 to-blue-50/50 px-4 py-3">
                <p className="text-sm font-semibold text-blue-900">
                  📊 Calculation: {bulkStudentCount} students × {Math.max(1, Math.floor(bulkForm.quantityPerStudent || 0))} per student = 
                  <span className="ml-1 text-lg text-blue-700">{requiredBulkQuantity} units needed</span>
                </p>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold text-slate-700">Remarks (Optional)</Label>
                <Textarea
                  value={bulkForm.remarks}
                  onChange={(e) => setBulkForm((prev) => ({ ...prev, remarks: e.target.value }))}
                  placeholder="e.g., 2026 school kit distribution, Annual event"
                  className="rounded-lg border-slate-300 focus:ring-blue-500 focus:border-blue-500 min-h-20"
                />
              </div>

              <Button 
                onClick={handleBulkDistribution} 
                disabled={bulkSaving}
                className="h-10 rounded-lg bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-semibold shadow-md w-full md:w-auto gap-2"
              >
                <Send className="h-4 w-4" />
                {bulkSaving ? "Distributing..." : "Distribute to Class"}
              </Button>
            </CardContent>
          </Card>
      )}

      {activeTab === "individual" && (
          <Card className="border-0 shadow-lg ring-1 ring-slate-200">
            <CardHeader className="pb-4">
              <CardTitle className="text-xl font-bold flex items-center gap-2">
                <ScanLine className="h-5 w-5 text-violet-500" />
                Scan & Distribute Stock to Students
              </CardTitle>
              <p className="text-sm text-slate-600 font-normal mt-1">Like supermarket scanner - scan multiple student barcodes to distribute same stock</p>
            </CardHeader>
            <CardContent className="pt-6">
              {/* Top: Stock Selection and Quantity */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl mb-6 items-end">
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Select Stock Item <span className="text-red-500">*</span></Label>
                  <Select
                    value={individualForm.itemId}
                    onValueChange={(value) => setIndividualForm((prev) => ({ ...prev, itemId: value }))}
                  >
                    <SelectTrigger className="h-11 rounded-lg border-slate-300">
                      <SelectValue placeholder="Select stock item" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeItems.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name} ({item.currentStock} {item.unit})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {(() => {
                  const selectedItem = activeItems.find(i => i.id === individualForm.itemId);
                  if (selectedItem?.hasSubCategories) {
                    return (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold text-slate-700">Sub-Category *</Label>
                        <Select
                          value={individualForm.subCategoryId}
                          onValueChange={(val) => setIndividualForm(prev => ({ ...prev, subCategoryId: val }))}
                        >
                          <SelectTrigger className="h-10 rounded-lg border-slate-300">
                            <SelectValue placeholder="Select sub-category" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedItem.subCategories?.map(sc => (
                              <SelectItem key={sc.id} value={sc.id}>
                                {sc.name} (Stock: {sc.currentStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }
                  return null;
                })()}
                
                {(() => {
                  const selectedItem = activeItems.find(i => i.id === individualForm.itemId);
                  if (selectedItem?.hasSubCategories) {
                    return (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold text-slate-700">Sub-Category *</Label>
                        <Select
                          value={individualForm.subCategoryId}
                          onValueChange={(val) => setIndividualForm(prev => ({ ...prev, subCategoryId: val }))}
                        >
                          <SelectTrigger className="h-10 rounded-lg border-slate-300">
                            <SelectValue placeholder="Select sub-category" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedItem.subCategories?.map(sc => (
                              <SelectItem key={sc.id} value={sc.id}>
                                {sc.name} (Stock: {sc.currentStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }
                  return null;
                })()}
                
                <div className="space-y-2 max-w-[180px]">
                  <Label className="text-sm font-semibold text-slate-700">Quantity per Student <span className="text-red-500">*</span></Label>
                  <Input
                    type="number"
                    min={1}
                    value={individualForm.quantity}
                    onChange={(e) => setIndividualForm((prev) => ({ ...prev, quantity: Number(e.target.value) || 1 }))}
                    placeholder="e.g., 1"
                    className="h-11 rounded-lg border-slate-300 focus:ring-violet-500 focus:border-violet-500"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Select Camera</Label>
                  <Select
                    value={selectedCamera}
                    onValueChange={setSelectedCamera}
                    disabled={scanStatus === "scanning" || cameraLoading}
                  >
                    <SelectTrigger className="h-11 rounded-lg border-slate-300 bg-white">
                      <SelectValue placeholder="Choose camera" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="environment">Back Camera (Recommended)</SelectItem>
                      <SelectItem value="user">Front Camera</SelectItem>
                      {cameraDevices.filter((device) => device.deviceId.trim() !== "").map((device, index) => (
                        <SelectItem key={`${device.deviceId}-${index}`} value={device.deviceId}>
                          {device.label || `Camera ${index + 1}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Main Layout: Left (Student List) and Right (Camera) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left Side: Scanned Students List and Remarks */}
                <div className="space-y-6">
                  {/* Scanned Students List */}
                  <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 bg-gradient-to-r from-emerald-50 to-emerald-50/50 flex items-center justify-between gap-3">
                      <div>
                        <Label className="text-sm font-bold text-slate-900 block">
                          Scanned Students
                        </Label>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {scannedStudents.length} student{scannedStudents.length !== 1 ? "s" : ""} ready for distribution
                        </p>
                      </div>
                      {scannedStudents.length > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            scannedStudentKeysRef.current.clear();
                            setScannedStudents([]);
                          }}
                          className="h-8 px-3 text-xs border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
                        >
                          Clear All
                        </Button>
                      )}
                    </div>

                    {scannedStudents.length === 0 ? (
                      <div className="p-6 text-center bg-slate-50">
                        <p className="text-sm text-slate-600 font-medium">No students scanned yet</p>
                        <p className="text-xs text-slate-500 mt-1">Start scanning barcodes and students will appear here</p>
                      </div>
                    ) : (
                      <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                        {scannedStudents.map((student, idx) => (
                          <div key={idx} className="px-3 py-3 hover:bg-emerald-50/60 transition-colors">
                            <div className="grid grid-cols-[30px_1fr_auto] items-start gap-3">
                              <div className="h-7 w-7 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold flex items-center justify-center mt-0.5">
                                {idx + 1}
                              </div>

                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 text-sm truncate">{student.studentFullName}</p>
                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                                    {student.classApplyingFor} {student.section || ""}
                                  </span>
                                  <span className="text-[11px] text-slate-500 font-mono">
                                    Reg: {student.registrationNumber || "-"}
                                  </span>
                                </div>
                              </div>

                              <button
                                onClick={() => {
                                  const studentKey = (
                                    student.registrationNumber || student.admissionNumber || student.id
                                  ).trim();
                                  scannedStudentKeysRef.current.delete(studentKey);
                                  setScannedStudents((prev) => prev.filter((_, i) => i !== idx));
                                }}
                                className="p-2 hover:bg-red-100 rounded-lg transition-colors text-red-600 hover:text-red-700 shrink-0"
                                title="Remove student"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Remarks */}
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold text-slate-700">Remarks (Optional)</Label>
                    <Textarea
                      value={individualForm.remarks}
                      onChange={(e) => setIndividualForm((prev) => ({ ...prev, remarks: e.target.value }))}
                      placeholder="e.g., School kit 2026, Annual distribution"
                      className="rounded-lg border-slate-300 focus:ring-violet-500 focus:border-violet-500 min-h-16"
                    />
                  </div>

                  {/* Distribute Button */}
                  <Button 
                    onClick={handleIndividualDistribution} 
                    disabled={individualSaving}
                    className="w-full h-11 rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-bold shadow-lg gap-2"
                  >
                    <Send className="h-5 w-5" />
                    {individualSaving ? "Distributing..." : `Distribute to ${scannedStudents.length > 0 ? scannedStudents.length : 0} Student${scannedStudents.length !== 1 ? "s" : ""}`}
                  </Button>
                </div>

                {/* Right Side: Camera and Controls */}
                <div>
                  <div className="border-2 border-dashed border-violet-300 rounded-xl p-6 bg-gradient-to-br from-violet-50 to-violet-50/50 space-y-4">
                    <p className="text-xs text-slate-600 text-center">
                      💡 If barcode does not detect, switch camera from the top selector.
                    </p>

                    {/* Video Display */}
                    <div className="space-y-3 max-w-lg mx-auto">
                      <p className="text-sm font-semibold text-slate-700 text-center">📷 Point camera at student barcode</p>
                      <div className="relative">
                        <div
                          id="stock-scanner-reader"
                          className="w-full rounded-lg border-4 border-violet-400 bg-black/90 shadow-lg min-h-56 max-h-72 overflow-hidden [&_video]:object-cover"
                        />
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                          <div className="gpay-scanner-frame h-52 w-52 rounded-2xl">
                            <span className="gpay-corner gpay-corner-tl" />
                            <span className="gpay-corner gpay-corner-tr" />
                            <span className="gpay-corner gpay-corner-bl" />
                            <span className="gpay-corner gpay-corner-br" />
                            <span className="gpay-scan-line" />
                          </div>
                        </div>
                      </div>
                      {scanStatus !== "scanning" && (
                        <p className="text-xs text-slate-600 text-center italic">Click "Start Scanning" below to begin.</p>
                      )}
                    </div>

                    {/* Scanner Status Messages */}
                    {cameraError && (
                      <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3">
                        <p className="text-sm text-red-700 font-medium">⚠️ {cameraError}</p>
                      </div>
                    )}

                    {scanStatus === "unsupported" && (
                      <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
                        <p className="text-sm text-amber-700">Camera not supported on this device.</p>
                      </div>
                    )}

                    {/* Control Buttons */}
                    <div className="flex gap-2 justify-center flex-wrap pt-2">
                      {scanStatus !== "scanning" ? (
                        <Button 
                          type="button" 
                          onClick={startScanning}
                          className="h-12 px-8 rounded-lg bg-gradient-to-r from-violet-600 to-violet-700 hover:from-violet-700 hover:to-violet-800 text-white font-bold text-base shadow-lg gap-2"
                        >
                          <ScanLine className="h-5 w-5" />
                          Start Scanning
                        </Button>
                      ) : (
                        <Button 
                          type="button" 
                          onClick={stopScanning}
                          className="h-12 px-8 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-base shadow-lg gap-2"
                        >
                          ⏹️ Stop Scanning
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Info Message */}
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mt-6">
                <p className="text-sm text-blue-900">
                  <span className="font-semibold">💡 How to use:</span><br />
                  1. Select stock item and quantity<br />
                  2. Click "Start Scanning" and keep camera running<br />
                  3. Scan each student's barcode one by one (beep sound on each scan)<br />
                  4. Camera keeps running—scan as many as you need<br />
                  5. Remove any student by clicking the X button<br />
                  6. Click "Distribute" when done with all students
                </p>
              </div>
            </CardContent>
          </Card>
      )}

      </div>
    </div>
  );
};

export default StockManagement;
