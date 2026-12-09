
import {
  Alert,
  Box,
  Chip,
  Checkbox,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  CircularProgress,
} from "@mui/material";

import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import SearchOutlinedIcon from "@mui/icons-material/SearchOutlined";
import NoteAddOutlinedIcon from "@mui/icons-material/NoteAddOutlined";
import InsertDriveFileOutlinedIcon from "@mui/icons-material/InsertDriveFileOutlined";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";

import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import * as mammoth from "mammoth";

import {
  fetchMyInspections,
  fetchInspectionFile,
  fetchDashboardPreferences,
  saveDashboardPreferences,
  type InspectionMeta,
  type InspectionFileMeta,
} from "@/shared/api/inspectionApi";
import { getSession } from "@/shared/utils/auth";

const PAGE_SIZE = 10;

const INSPECTION_TYPES = [
  "All",
  "Text",
  "Graphics",
  "Spelling",
  "Braille",
  "Barcode",
];

type ExtendedInspection = InspectionMeta & {
  reportName?: string;
};

type PreviewSide = "master" | "sample";

type SnackbarState = {
  open: boolean;
  message: string;
  severity: "info" | "success" | "warning" | "error";
};

const statusChipColor = (
  status: string
): "success" | "error" | "warning" | "default" => {
  switch (status?.toLowerCase()) {
    case "completed":
      return "success";

    case "failed":
    case "cancelled":
      return "error";

    case "processing":
    case "submitted":
      return "warning";

    default:
      return "default";
  }
};

const formatDateTime = (
  value: string | null | undefined
): string => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
};

const getReportName = (
  inspection: ExtendedInspection
): string => {
  return (
    inspection.reportName ||
    inspection.sampleFile?.fileName ||
    inspection.inspectionFile?.fileName ||
    inspection.masterFile?.fileName ||
    `Report ${inspection.inspectionId}`
  );
};

const getExtension = (fileName: string): string => {
  return fileName.split(".").pop()?.toLowerCase() || "";
};

const getPreviewFile = (
  inspection: InspectionMeta
): {
  file: InspectionFileMeta;
  side: PreviewSide;
} | null => {
  if (inspection.masterFile) {
    return {
      file: inspection.masterFile,
      side: "master",
    };
  }

  if (inspection.sampleFile) {
    return {
      file: inspection.sampleFile,
      side: "sample",
    };
  }

  // Single-file inspections, such as Barcode.
  if (inspection.inspectionFile) {
    return {
      file: inspection.inspectionFile,
      side: "master",
    };
  }

  return null;
};

const truncatedCellSx = {
  maxWidth: 190,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

/* -------------------------------------------------------------------------- */
/*                         Actual File Preview                                */
/* -------------------------------------------------------------------------- */

function FilePreview({
  inspection,
}: {
  inspection: InspectionMeta;
}) {
  const preview = getPreviewFile(inspection);

  const [previewUrl, setPreviewUrl] = useState("");
  const [documentText, setDocumentText] = useState("");
  const [loading, setLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);

  const fileName = preview?.file.fileName ?? "";
  const extension = getExtension(fileName);

  useEffect(() => {
    let active = true;
    let objectUrl = "";

    const loadFile = async () => {
      if (!preview) return;

      setLoading(true);
      setPreviewError(false);
      setPreviewUrl("");
      setDocumentText("");

      try {
        const file = await fetchInspectionFile(
          inspection.inspectionId,
          preview.side,
          preview.file.fileName
        );

        if (!active) return;

        if (!file) {
          setPreviewError(true);
          return;
        }

        if (extension === "docx") {
          const arrayBuffer = await file.arrayBuffer();

          const result = await mammoth.extractRawText({
            arrayBuffer,
          });

          if (active) {
            setDocumentText(result.value || "No document text found.");
          }
        } else {
          objectUrl = URL.createObjectURL(file);

          if (active) {
            setPreviewUrl(objectUrl);
          }
        }
      } catch (error) {
        console.error("File preview error:", error);

        if (active) {
          setPreviewError(true);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void loadFile();

    return () => {
      active = false;

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [
    inspection.inspectionId,
    preview?.side,
    preview?.file.fileName,
    extension,
  ]);

  const isImage = [
    "png",
    "jpg",
    "jpeg",
    "webp",
    "gif",
  ].includes(extension);

  const isPdf = extension === "pdf";

  return (
    <Box
      title={fileName || "Uploaded file"}
      sx={{
        width: 110,
        height: 120,
        flexShrink: 0,
        border: "1px solid #e0e0e0",
        borderRadius: 1,
        bgcolor: "#fff",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
      }}
    >
      {!preview ? (
        <InsertDriveFileOutlinedIcon
          sx={{ fontSize: 36, color: "#8292a5" }}
        />
      ) : loading ? (
        <CircularProgress size={22} />
      ) : previewError ? (
        <Box sx={{ textAlign: "center", p: 1 }}>
          <InsertDriveFileOutlinedIcon
            sx={{ fontSize: 30, color: "#8292a5" }}
          />
          <Typography 
            sx={{ fontSize: 10 }}>
            Preview unavailable
          </Typography>
        </Box>
      ) : isImage && previewUrl ? (
        <Box
          component="img"
          src={previewUrl}
          alt={fileName}
          sx={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
          }}
        />
      ) : isPdf && previewUrl ? (
        <Box
          component="iframe"
          src={`${previewUrl}#page=1&toolbar=0&navpanes=0`}
          title={`Preview of ${fileName}`}
          sx={{
            width: "100%",
            height: "100%",
            border: 0,
            pointerEvents: "none",
          }}
        />
      ) : extension === "docx" && documentText ? (
        <Box
          sx={{
            width: "100%",
            height: "100%",
            p: 0.7,
            overflow: "hidden",
            bgcolor: "#fff",
          }}
        >
          <Typography
            sx={{
              fontSize: 7,
              lineHeight: 1.35,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
            }}
          >
            {documentText.slice(0, 1000)}
          </Typography>
        </Box>
      ) : isPdf ? (
        <PictureAsPdfOutlinedIcon
          sx={{ fontSize: 36, color: "#e55353" }}
        />
      ) : (
        <Box sx={{ textAlign: "center" }}>
          <InsertDriveFileOutlinedIcon
            sx={{ fontSize: 34, color: "#8292a5" }}
          />
          <Typography
            sx={{ fontSize: 10, textTransform: "uppercase" }}
          >
            {extension || "FILE"}
          </Typography>
        </Box>
      )}
    </Box>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Dashboard                                     */
/* -------------------------------------------------------------------------- */

export default function DashboardPage() {
  const navigate = useNavigate();
  const authenticatedEmail = getSession()?.email?.toLowerCase() ?? null;

  const [page, setPage] = useState(0);

  // Column widths are percentages so the table continues to fit the viewport.
  const [columnWidths, setColumnWidths] = useState<number[]>([
    5, 10, 14, 14, 8, 14, 14, 8, 13,
  ]);
  const [columnWidthsLoaded, setColumnWidthsLoaded] = useState(false);
  const preferenceLoadSequenceRef = useRef(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeEmailRef = useRef(authenticatedEmail);
  activeEmailRef.current = authenticatedEmail;
  const tableContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const requestSequence = ++preferenceLoadSequenceRef.current;
    setColumnWidthsLoaded(false);

    let cancelled = false;
    const loadPreferences = async () => {
      try {
        if (!authenticatedEmail) {
          throw new Error("No authenticated user");
        }
        const preferences = await fetchDashboardPreferences();
        if (
          cancelled ||
          requestSequence !== preferenceLoadSequenceRef.current
        ) {
          return;
        }

        const saved = preferences.dashboard_column_widths;
        const valid =
          Array.isArray(saved) &&
          saved.length === 9 &&
          saved.every((width) =>
            typeof width === "number" &&
            Number.isFinite(width) &&
            width > 0
          ) &&
          Math.abs(saved.reduce((sum, width) => sum + width, 0) - 100) <= 0.01;

        const restored = valid
          ? [...saved]
          : [5, 10, 14, 14, 8, 14, 14, 8, 13];
        setColumnWidths(restored);
      } catch (error) {
        if (!cancelled && requestSequence === preferenceLoadSequenceRef.current) {
          const defaults = [5, 10, 14, 14, 8, 14, 14, 8, 13];
          setColumnWidths(defaults);
          console.error("Failed to load dashboard column preferences:", error);
        }
      } finally {
        if (!cancelled && requestSequence === preferenceLoadSequenceRef.current) {
          setColumnWidthsLoaded(true);
        }
      }
    };

    void loadPreferences();
    return () => {
      cancelled = true;
    };
  }, [authenticatedEmail]);

  useEffect(() => {
    return () => {
      preferenceLoadSequenceRef.current += 1;
    };
  }, []);

  const startColumnResize = (
    event: React.MouseEvent<HTMLSpanElement>,
    columnIndex: number
  ) => {
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const startWidths = [...columnWidths];
    const containerWidth = tableContainerRef.current?.clientWidth || 1000;
    const minWidth = 5;
    const resizeEmail = authenticatedEmail;
    let resizedWidths = startWidths;
    let hasResized = false;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaPercent =
        ((moveEvent.clientX - startX) / containerWidth) * 100;
      const maxDelta = startWidths[columnIndex + 1] - minWidth;
      const minDelta = minWidth - startWidths[columnIndex];
      const adjustedDelta = Math.max(
        minDelta,
        Math.min(maxDelta, deltaPercent)
      );

      const next = [...startWidths];
      next[columnIndex] = startWidths[columnIndex] + adjustedDelta;
      next[columnIndex + 1] = startWidths[columnIndex + 1] - adjustedDelta;
      resizedWidths = next;
      hasResized = adjustedDelta !== 0;
      setColumnWidths(next);
    };

    const handleMouseUp = () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      if (
        columnWidthsLoaded &&
        resizeEmail &&
        resizeEmail === activeEmailRef.current &&
        hasResized
      ) {
        const latestWidths = [...resizedWidths];
        saveQueueRef.current = saveQueueRef.current
          .catch(() => undefined)
          .then(async () => {
            if (resizeEmail !== activeEmailRef.current) return;
            try {
              await saveDashboardPreferences(latestWidths);
            } catch (error) {
              console.error("Failed to save dashboard column preferences:", error);
            }
          });
      }
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  const renderResizableHeader = (label: string, index: number) => (
    <TableCell
      key={label}
      title={label}
      sx={{
        position: "relative",
        userSelect: "none",
        overflow: "visible !important",
        pr: 2,
      }}
    >
      {label}
      {index < columnWidths.length - 1 && (
        <Box
          component="span"
          onMouseDown={(event: React.MouseEvent<HTMLSpanElement>) =>
            startColumnResize(event, index)
          }
          title="Drag to adjust column width"
          sx={{
            position: "absolute",
            top: 0,
            right: 0,
            width: 7,
            height: "100%",
            cursor: "col-resize",
            zIndex: 2,
            "&:hover": { bgcolor: "#90caf9" },
            "&:active": { bgcolor: "#1976d2" },
          }}
        />
      )}
    </TableCell>
  );

  const [searchText, setSearchText] = useState("");

  const [selectedType, setSelectedType] = useState("All");

  const [selectedInspectionIds, setSelectedInspectionIds] =
    useState<Set<string>>(new Set());

  const [snackbar, setSnackbar] = useState<SnackbarState>({
    open: false,
    message: "",
    severity: "info",
  });

  const showMessage = (
    message: string,
    severity: SnackbarState["severity"] = "info"
  ) => {
    setSnackbar({
      open: true,
      message,
      severity,
    });
  };

  /* -------------------------- Fetch inspections -------------------------- */

  const {
    data: inspections,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["inspections"],
    queryFn: () => fetchMyInspections(),
    staleTime: 5000,

    refetchInterval: (query) => {
      const rows = query.state.data as
        | InspectionMeta[]
        | undefined;

      return rows?.some((inspection) =>
        ["submitted", "processing"].includes(
          String(inspection.status).toLowerCase()
        )
      )
        ? 15000
        : false;
    },
  });

  const rows = inspections ?? [];

  /* ------------------------------ Search -------------------------------- */

  const filteredRows = useMemo(() => {
    const search = searchText.trim().toLowerCase();

    return rows.filter((inspection) => {
      const extended = inspection as ExtendedInspection;

      const searchableValues = [
        inspection.inspectionId,
        extended.reportName,
        inspection.inspectionType,
        inspection.masterFile?.fileName,
        inspection.sampleFile?.fileName,
        inspection.inspectionFile?.fileName,
      ];

      const matchesSearch =
        !search ||
        searchableValues.some((value) =>
          String(value ?? "").toLowerCase().includes(search)
        );

      const type = String(
        inspection.inspectionType ?? ""
      ).toLowerCase();

      const matchesType =
        selectedType === "All" ||
        type === selectedType.toLowerCase();

      return matchesSearch && matchesType;
    });
  }, [rows, searchText, selectedType]);

  const pagedRows = filteredRows.slice(
    page * PAGE_SIZE,
    page * PAGE_SIZE + PAGE_SIZE
  );

  /* ----------------------------- Selection ------------------------------ */

  const hasSelections = selectedInspectionIds.size > 0;

  const selectedCount = selectedInspectionIds.size;

  const allCurrentPageSelected =
    pagedRows.length > 0 &&
    pagedRows.every((inspection) =>
      selectedInspectionIds.has(inspection.inspectionId)
    );

  const indeterminate =
    pagedRows.some((inspection) =>
      selectedInspectionIds.has(inspection.inspectionId)
    ) && !allCurrentPageSelected;

  const toggleSelectAll = () => {
    setSelectedInspectionIds((previous) => {
      const updated = new Set(previous);

      if (allCurrentPageSelected) {
        pagedRows.forEach((inspection) => {
          updated.delete(inspection.inspectionId);
        });
      } else {
        pagedRows.forEach((inspection) => {
          updated.add(inspection.inspectionId);
        });
      }

      return updated;
    });
  };

  const handleSelectInspection = (
    inspectionId: string,
    checked: boolean
  ) => {
    setSelectedInspectionIds((previous) => {
      const updated = new Set(previous);

      if (checked) {
        updated.add(inspectionId);
      } else {
        updated.delete(inspectionId);
      }

      return updated;
    });
  };

  /* ------------------------- Open inspection ---------------------------- */

  const openInspection = (
    inspection: InspectionMeta
  ) => {
    navigate(
      `/inspection-result/${inspection.inspectionId}`
    );
  };

  /* ---------------------------- Download -------------------------------- */

  const handleDownloadSelected = async () => {
    if (!hasSelections) return;

    const selectedRows = rows.filter((inspection) =>
      selectedInspectionIds.has(inspection.inspectionId)
    );

    let downloadedCount = 0;

    for (const inspection of selectedRows) {
      const files: {
        file: InspectionFileMeta;
        side: PreviewSide;
      }[] = [];

      if (inspection.masterFile) {
        files.push({
          file: inspection.masterFile,
          side: "master",
        });
      }

      if (inspection.sampleFile) {
        files.push({
          file: inspection.sampleFile,
          side: "sample",
        });
      }

      if (
        !inspection.masterFile &&
        !inspection.sampleFile &&
        inspection.inspectionFile
      ) {
        files.push({
          file: inspection.inspectionFile,
          side: "master",
        });
      }

      for (const item of files) {
        try {
          const file = await fetchInspectionFile(
            inspection.inspectionId,
            item.side,
            item.file.fileName
          );

          if (!file) continue;

          const url = URL.createObjectURL(file);
          const link = document.createElement("a");

          link.href = url;
          link.download = item.file.fileName;

          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);

          window.setTimeout(() => {
            URL.revokeObjectURL(url);
          }, 1000);

          downloadedCount++;
        } catch (error) {
          console.error("Download error:", error);
        }
      }
    }

    if (downloadedCount > 0) {
      showMessage(
        `${downloadedCount} file(s) downloaded successfully.`,
        "success"
      );
    } else {
      showMessage(
        "Unable to download the selected files.",
        "error"
      );
    }
  };

  /* ----------------------------- Delete --------------------------------- */

  const handleDeleteSelected = () => {
    if (!hasSelections) return;

    showMessage(
      "Delete functionality is not connected to the backend yet.",
      "warning"
    );
  };

  /* ------------------------------ Notes --------------------------------- */

  const handleNotes = () => {
    if (!hasSelections) return;

    showMessage(
      "Notes functionality is not enabled yet.",
      "info"
    );
  };

  /* ------------------------------ Search -------------------------------- */

  const handleSearchChange = (value: string) => {
    setSearchText(value);
    setPage(0);
  };

  const handleTypeChange = (value: string) => {
    setSelectedType(value);
    setPage(0);
  };

  /* ---------------------------- Snackbar -------------------------------- */

  const handleSnackbarClose = (
    _event?: React.SyntheticEvent | Event,
    reason?: string
  ) => {
    if (reason === "clickaway") return;

    setSnackbar((previous) => ({
      ...previous,
      open: false,
    }));
  };

  /* ---------------------------------------------------------------------- */
  /*                                  UI                                    */
  /* ---------------------------------------------------------------------- */

  return (
    <Box
      sx={{
        p: { xs: 2, md: 4 },
        bgcolor: "#fff",
        minHeight: "100%",
      }}
    >
      {/* Dashboard heading */}

      <Box sx={{ mb: 3 }}>
        <Typography
          variant="h4"
          sx={{
            fontWeight: 700,
            color: "#343a40",
          }}
        >
          Dashboard
        </Typography>

        <Typography
          variant="body2"
          sx={{ color: "#7a8490", mt: 0.5 }}
        >
          View and manage your recent inspections and reports.
        </Typography>
      </Box>

      {/* Notes section */}

      <Paper
        variant="outlined"
        sx={{
          mb: 3,
          borderRadius: 1,
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            p: 2,
            bgcolor: "#f7f8fa",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Typography
            variant="h6"
            sx={{
              fontWeight: 700,
              color: "#495057",
            }}
          >
            Notes: 0
          </Typography>

          <Tooltip title="Notes are not enabled yet">
            <span>
              <IconButton
                size="small"
                disabled={!hasSelections}
                onClick={handleNotes}
                sx={{
                  bgcolor: "#e8e9ed",
                  color: "#8a9099",
                  borderRadius: 1,

                  "&:hover": {
                    bgcolor: "#dedfe4",
                  },

                  "&.Mui-disabled": {
                    bgcolor: "#f0f1f3",
                    color: "#c3c7cd",
                  },
                }}
                aria-label="Notes"
              >
                <NoteAddOutlinedIcon />
              </IconButton>
            </span>
          </Tooltip>
        </Box>

        <Box sx={{ p: 2 }}>
          <Typography
            variant="body2"
            color="text.secondary"
          >
            No notes available.
          </Typography>
        </Box>
      </Paper>

      {/* Recent inspections heading */}

      <Box sx={{ mb: 2 }}>
        <Typography
          variant="h5"
          sx={{
            fontWeight: 700,
            color: "#343a40",
          }}
        >
          Recent Inspections
        </Typography>

        <Typography
          variant="body2"
          color="text.secondary"
        >
          {filteredRows.length} inspection(s)
        </Typography>
      </Box>

      {/* Common action toolbar */}

      <Paper
        variant="outlined"
        sx={{
          mb: 2,
          p: 1.5,
          borderRadius: 1,
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 1.5,
          }}
        >
          {/* Select all */}

          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.5,
            }}
          >
            <Checkbox
              size="small"
              checked={allCurrentPageSelected}
              indeterminate={indeterminate}
              onChange={toggleSelectAll}
              disabled={pagedRows.length === 0}
            />

            <Typography
              variant="body2"
              color="text.secondary"
            >
              Select all
            </Typography>

            {hasSelections && (
              <Chip
                size="small"
                label={`${selectedCount} selected`}
                sx={{
                  ml: 1,
                  bgcolor: "#e8e8f3",
                  color: "#2A276E",
                  fontWeight: 600,
                }}
              />
            )}
          </Box>

          {/* Common actions */}

          <Box sx={{ display: "flex", gap: 1 }}>
            <Tooltip title="Add to Notes">
              <span>
                <IconButton
                  onClick={handleNotes}
                  disabled={!hasSelections}
                  size="medium"
                  sx={{
                    bgcolor: hasSelections
                      ? "#2A276E"
                      : "#f1f2f4",
                    color: hasSelections
                      ? "#fff"
                      : "#b8bdc5",
                    borderRadius: 1,

                    "&:hover": {
                      bgcolor: hasSelections
                        ? "#1f1d57"
                        : "#f1f2f4",
                    },
                  }}
                >
                  <NoteAddOutlinedIcon />
                </IconButton>
              </span>
            </Tooltip>

            <Tooltip title="Download selected">
              <span>
                <IconButton
                  onClick={handleDownloadSelected}
                  disabled={!hasSelections}
                  size="medium"
                  sx={{
                    bgcolor: hasSelections
                      ? "#2A276E"
                      : "#f1f2f4",
                    color: hasSelections
                      ? "#fff"
                      : "#b8bdc5",
                    borderRadius: 1,

                    "&:hover": {
                      bgcolor: hasSelections
                        ? "#1f1d57"
                        : "#f1f2f4",
                    },
                  }}
                >
                  <DownloadOutlinedIcon />
                </IconButton>
              </span>
            </Tooltip>

            <Tooltip title="Delete selected">
              <span>
                <IconButton
                  onClick={handleDeleteSelected}
                  disabled={!hasSelections}
                  size="medium"
                  sx={{
                    bgcolor: hasSelections
                      ? "#2A276E"
                      : "#f1f2f4",
                    color: hasSelections
                      ? "#fff"
                      : "#b8bdc5",
                    borderRadius: 1,

                    "&:hover": {
                      bgcolor: hasSelections
                        ? "#1f1d57"
                        : "#f1f2f4",
                    },
                  }}
                >
                  <DeleteOutlinedIcon />
                </IconButton>
              </span>
            </Tooltip>
          </Box>
        </Box>

        {/* Search and inspection type filter */}

        <Box
          sx={{
            mt: 2,
            pt: 2,
            borderTop: "1px solid #e5e7eb",
            display: "flex",
            gap: 1.5,
            flexWrap: "wrap",
          }}
        >
          <TextField
            size="small"
            placeholder="Search by ID, report name or file name..."
            value={searchText}
            onChange={(event) =>
              handleSearchChange(event.target.value)
            }
            sx={{
              flex: 1,
              minWidth: { xs: "100%", sm: 260 },
              maxWidth: 430,

              "& .MuiOutlinedInput-root": {
                bgcolor: "#fff",
              },
            }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchOutlinedIcon
                      sx={{ color: "#8a929c" }}
                    />
                  </InputAdornment>
                ),
              },
            }}
          />

          <Select
            size="small"
            value={selectedType}
            onChange={(event) =>
              handleTypeChange(String(event.target.value))
            }
            sx={{
              minWidth: 180,
              bgcolor: "#fff",
            }}
            displayEmpty
          >
            {INSPECTION_TYPES.map((type) => (
              <MenuItem key={type} value={type}>
                {type === "All"
                  ? "All inspection types"
                  : type}
              </MenuItem>
            ))}
          </Select>
        </Box>
      </Paper>

      {/* Inspection table */}

      <TableContainer
        ref={tableContainerRef}
        component={Paper}
        variant="outlined"
        sx={{
          width: "100%",
          maxWidth: "100%",
          borderRadius: 1,
          overflowX: "hidden",
        }}
      >
        {!columnWidthsLoaded ? (
          <Box
            sx={{
              height: 300,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <CircularProgress size={28} />
          </Box>
        ) : (
          <Table
            size="small"
            sx={{
              width: "100%",
              tableLayout: "fixed",
              "& th, & td": {
                px: { xs: 0.5, sm: 1 },
                overflow: "hidden",
                textOverflow: "ellipsis",
              },
            }}
          >
          <colgroup>
            {columnWidths.map((width, index) => (
              <col key={index} style={{ width: `${width}%` }} />
            ))}
          </colgroup>
          <TableHead>
            <TableRow
              sx={{
                bgcolor: "#f7f8fa",

                "& th": {
                  fontWeight: 700,
                  color: "#495057",
                  py: 1.5,
                  whiteSpace: "normal",
                },
              }}
            >
              <TableCell padding="checkbox">
                <Checkbox
                  size="small"
                  checked={allCurrentPageSelected}
                  indeterminate={indeterminate}
                  onChange={toggleSelectAll}
                  disabled={pagedRows.length === 0}
                />
              </TableCell>
              {renderResizableHeader("Preview", 1)}
              {renderResizableHeader("Inspection ID", 2)}
              {renderResizableHeader("Report Name", 3)}
              {renderResizableHeader("Type", 4)}
              {renderResizableHeader("Master File", 5)}
              {renderResizableHeader("Sample File", 6)}
              {renderResizableHeader("Status", 7)}
              {renderResizableHeader("Completed Date", 8)}
            </TableRow>
          </TableHead>

          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={9}>
                  <Box
                    sx={{
                      py: 4,
                      display: "flex",
                      justifyContent: "center",
                    }}
                  >
                    <CircularProgress size={28} />
                  </Box>
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell colSpan={9}>
                  <Box
                    sx={{
                      py: 4,
                      textAlign: "center",
                      color: "error.main",
                    }}
                  >
                    Unable to load inspections. Please try again.
                  </Box>
                </TableCell>
              </TableRow>
            ) : pagedRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9}>
                  <Box
                    sx={{
                      py: 5,
                      textAlign: "center",
                    }}
                  >
                    <Typography
                      color="text.secondary"
                     sx={{ fontWeight: 500 }}
                    >
                      {searchText || selectedType !== "All"
                        ? "No inspections match your search or filter."
                        : "No inspections yet — start one from the workspace."}
                    </Typography>
                  </Box>
                </TableCell>
              </TableRow>
            ) : (
              pagedRows.map((inspection) => {
                const extended =
                  inspection as ExtendedInspection;

                const selected =
                  selectedInspectionIds.has(
                    inspection.inspectionId
                  );

                return (
                  <TableRow
                    key={inspection.inspectionId}
                    hover
                    selected={selected}
                    sx={{
                      cursor: "pointer",

                      "&.Mui-selected": {
                        bgcolor: "#e3f2fd",
                      },

                      "&.Mui-selected:hover": {
                        bgcolor: "#d7ebfa",
                      },

                      "& td": {
                        py: 1.5,
                      },
                    }}
                    onClick={() =>
                      openInspection(inspection)
                    }
                  >
                    <TableCell padding="checkbox">
                      <Checkbox
                        size="small"
                        checked={selected}
                        onClick={(event) =>
                          event.stopPropagation()
                        }
                        onChange={(event) =>
                          handleSelectInspection(
                            inspection.inspectionId,
                            event.target.checked
                          )
                        }
                      />
                    </TableCell>

                    <TableCell
                      title={getPreviewFile(inspection)?.file.fileName || "Preview"}
                      sx={{ whiteSpace: "nowrap" }}
                    >
                      <FilePreview
                        inspection={inspection}
                      />
                    </TableCell>

                    <TableCell
                      sx={{
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        maxWidth: 0,
                      }}
                      title={inspection.inspectionId || ""}
                    >
                      {inspection.inspectionId || "—"}
                    </TableCell>

                    <TableCell
                      sx={truncatedCellSx}
                      title={getReportName(extended)}
                    >
                      {getReportName(extended)}
                    </TableCell>

                    <TableCell
                      title={inspection.inspectionType || "—"}
                      sx={{
                        textTransform: "capitalize",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {inspection.inspectionType || "—"}
                    </TableCell>

                    <TableCell
                      sx={truncatedCellSx}
                      title={
                        inspection.masterFile?.fileName ||
                        undefined
                      }
                    >
                      {inspection.masterFile?.fileName || "—"}
                    </TableCell>

                    <TableCell
                      sx={truncatedCellSx}
                      title={
                        inspection.sampleFile?.fileName ||
                        inspection.inspectionFile?.fileName ||
                        undefined
                      }
                    >
                      {inspection.sampleFile?.fileName ||
                        inspection.inspectionFile?.fileName ||
                        "—"}
                    </TableCell>

                    <TableCell
                      title={inspection.status || "—"}
                      sx={{ whiteSpace: "nowrap" }}
                    >
                      <Chip
                        size="small"
                        color={statusChipColor(
                          inspection.status
                        )}
                        label={
                          inspection.status === "processing"
                            ? "Processing..."
                            : inspection.status
                        }
                        sx={{
                          textTransform: "capitalize",
                          fontWeight: 500,
                        }}
                      />
                    </TableCell>

                    <TableCell
                      title={formatDateTime(inspection.completedAt) || "—"}
                      sx={{
                        whiteSpace: "nowrap",
                        color: "#737d89",
                      }}
                    >
                      {formatDateTime(
                        inspection.completedAt
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
          </Table>
        )}

        {/* Pagination */}

        {filteredRows.length > 0 && (
          <TablePagination
            component="div"
            count={filteredRows.length}
            page={page}
            onPageChange={(_, newPage) =>
              setPage(newPage)
            }
            rowsPerPage={PAGE_SIZE}
            rowsPerPageOptions={[PAGE_SIZE]}
            sx={{
              borderTop: "1px solid #e5e7eb",
            }}
          />
        )}
      </TableContainer>

      {/* Notifications */}

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3500}
        onClose={handleSnackbarClose}
        anchorOrigin={{
          vertical: "bottom",
          horizontal: "right",
        }}
      >
        <Alert
          onClose={handleSnackbarClose}
          severity={snackbar.severity}
          variant="filled"
          sx={{ width: "100%" }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
