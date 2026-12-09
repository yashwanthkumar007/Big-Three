import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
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
} from "@mui/material";
import AddOutlinedIcon from "@mui/icons-material/AddOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import BlockOutlinedIcon from "@mui/icons-material/BlockOutlined";
import CheckCircleOutlineOutlinedIcon from "@mui/icons-material/CheckCircleOutlineOutlined";
import LockResetOutlinedIcon from "@mui/icons-material/LockResetOutlined";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import DoneOutlinedIcon from "@mui/icons-material/DoneOutlined";
import { Controller, useForm } from "react-hook-form";
import {
  createUser,
  deleteUser,
  disableUser,
  downloadAdminList,
  enableUser,
  getUsers,
  logAuditEvent,
  resetUserPassword,
  sendVerificationEmail,
  updateUser,
  type AccountTypeOption,
  type User,
  type UserStatus,
} from "../systemApi";
import { BRAND_NAVY, fmtDate, fmtDateTime } from "../components/adminUtils";
import { ConfirmDialog, DetailDialog, SnackBar, type Snack } from "../components/adminUi";
/** Only two account types exist: "user" and "Administrator". */
const ACCOUNT_TYPES: AccountTypeOption[] = ["user", "Administrator"];
/** Normalize account type strings coming from the backend ("User") to the select option ("user"). */
const normalizeAccountType = (value: string): AccountTypeOption =>
  value.trim().toLowerCase() === "administrator" ? "Administrator" : "user";
const STATUSES: UserStatus[] = ["Active", "Inactive", "Locked"];
// Reuse the most recently loaded list during navigation. The background request
// still runs, so a subsequent visit is immediate without showing stale data forever.
let cachedUsers: User[] | null = null;
const COLUMNS = [
  "Username",
  "Email",
  "First Name",
  "Account Type",
  "Status",
  "Last Login",
  "Created Date",
  "Email Verification",
  "Actions",
];
const statusChip = (status: UserStatus) => (
  <Chip
    size="small"
    label={status}
    color={status === "Active" ? "success" : status === "Locked" ? "error" : "warning"}
    sx={{ fontWeight: 600 }}
  />
);
const verificationChip = (
  verified: boolean | undefined,
  sendingUserId: string | null,
  userId: string
) => {
  if (sendingUserId === userId) {
    return (
      <Chip
        size="small"
        label="Sending..."
        color="warning"
        variant="outlined"
        sx={{ fontWeight: 600, cursor: "default" }}
      />
    );
  }
  if (verified) {
    return (
      <Chip
        size="small"
        label="✓ Verified"
        color="success"
        variant="outlined"
        sx={{ fontWeight: 600 }}
      />
    );
  }
  return (
    <Chip
      size="small"
      label="Unverified"
      color="error"
      variant="outlined"
      sx={{ fontWeight: 600 }}
    />
  );
};

/** Displays the complete cell value on hover without changing the table width. */
function TruncatedCell({
  value,
  fontWeight = 400,
}: {
  value: string | number | null | undefined;
  fontWeight?: number;
}) {
  const displayValue =
    value === null || value === undefined || String(value).trim() === ""
      ? "N/A"
      : String(value);

  const textRef = useRef<HTMLSpanElement | null>(null);
  const [isOverflowed, setIsOverflowed] = useState(false);

  useEffect(() => {
    const element = textRef.current;
    if (!element) return;

    const checkOverflow = () => {
      setIsOverflowed(element.scrollWidth > element.clientWidth + 1);
    };

    checkOverflow();

    // Re-check when the table column changes size (for example, on resize).
    const observer = new ResizeObserver(checkOverflow);
    observer.observe(element);

    return () => observer.disconnect();
  }, [displayValue]);

  return (
    <Tooltip
      title={isOverflowed ? displayValue : ""}
      arrow
      placement="top"
      enterDelay={300}
      disableHoverListener={!isOverflowed}
      disableFocusListener={!isOverflowed}
      disableTouchListener={!isOverflowed}
    >
      <Box
        ref={textRef}
        component="span"
        sx={{
          display: "block",
          width: "100%",
          minWidth: 0,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          fontWeight,
        }}
      >
        {displayValue}
      </Box>
    </Tooltip>
  );
}

type FormValues = {
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  accountType: AccountTypeOption;
  company: string;
  accountStatus: UserStatus;
  password: string;
  confirmPassword: string;
  emailNotificationEnabled: string;
};
type ConfirmKind = "disable" | "enable" | "reset" | "delete";
const CONFIRM_TEXT: Record<ConfirmKind, (name: string) => string> = {
  disable: (n) => `Disable the account "${n}"? The user will no longer be able to log in.`,
  enable: (n) => `Re-enable the account "${n}"?`,
  reset: (n) => `Send a password reset for "${n}"? The user will be required to set a new password at next login.`,
  delete: (n) => `Permanently delete the user "${n}"? This action cannot be undone.`,
};
function UserFormDialog({
  open,
  user,
  existingEmails,
  onClose,
  onSaved,
}: {
  open: boolean;
  user: User | null;
  existingEmails: string[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    reset,
    getValues,
    formState: { errors },
  } = useForm<FormValues>();
  useEffect(() => {
    if (open) {
      reset(
        user
          ? {
              username: user.username,
              email: user.email,
              firstName: user.firstName,
              lastName: user.lastName,
              accountType: normalizeAccountType(user.accountType),
              company: user.company,
              accountStatus: user.accountStatus,
              password: "",
              confirmPassword: "",
              emailNotificationEnabled: String(user.emailNotificationEnabled),
            }
          : {
              username: "",
              email: "",
              firstName: "",
              lastName: "",
              accountType: "user",
              company: "Viatris",
              accountStatus: "Active",
              password: "",
              confirmPassword: "",
              emailNotificationEnabled: "true",
            }
      );
    }
  }, [open, user, reset]);
  const save = async (values: FormValues) => {
    setBusy(true);
    setError(null);
    try {
      if (user) {
        await updateUser(user.id, {
          username: values.username,
          email: values.email,
          firstName: values.firstName,
          lastName: values.lastName,
          accountType: values.accountType,
          company: values.company,
          accountStatus: values.accountStatus,
          emailNotificationEnabled: values.emailNotificationEnabled === "true",
        });
        onSaved(`User "${values.username}" updated.`);
      } else {
        await createUser({
          username: values.username,
          email: values.email,
          firstName: values.firstName,
          lastName: values.lastName,
          accountType: values.accountType,
          company: values.company,
          accountStatus: values.accountStatus,
          password: values.password,
          confirmPassword: values.confirmPassword,
          emailNotificationEnabled: values.emailNotificationEnabled === "true",
        });
        onSaved(`User "${values.username}" created.`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save user.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, color: "#fff", bgcolor: BRAND_NAVY, py: 2.5, borderBottom: "1px solid rgba(255,255,255,.12)" }}>{user ? "Edit User" : "Add User"}</DialogTitle>
      <DialogContent dividers>
        {error && (
          <Typography color="error" variant="body2" sx={{ mb: 2 }}>
            {error}
          </Typography>
        )}
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2, pt: 0.5 }}>
          <Controller
            name="username"
            control={control}
            rules={{
              required: "Username is required.",
            }}
            render={({ field }) => (
              <TextField
                {...field}
                label="Username *"
                size="small"
                error={Boolean(errors.username)}
                helperText={errors.username?.message ?? " "}
              />
            )}
          />
          <Controller
            name="email"
            control={control}
            rules={{
              required: "Email is required.",
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: "Enter a valid email address." },
              // Email is the unique identifier for a user account.
              validate: (value) =>
                !!user ||
                !existingEmails.includes(value.trim().toLowerCase()) ||
                "Email already registered.",
            }}
            render={({ field }) => (
              <TextField
                {...field}
                label="Email *"
                size="small"
                disabled={Boolean(user)}
                error={Boolean(errors.email)}
                helperText={errors.email?.message ?? (user ? "Email cannot be changed." : " ")}
              />
            )}
          />
          <Controller
            name="firstName"
            control={control}
            rules={{ required: "First name is required." }}
            render={({ field }) => (
              <TextField
                {...field}
                label="First Name *"
                size="small"
                error={Boolean(errors.firstName)}
                helperText={errors.firstName?.message ?? " "}
              />
            )}
          />
          <Controller
            name="lastName"
            control={control}
            rules={{ required: "Last name is required." }}
            render={({ field }) => (
              <TextField
                {...field}
                label="Last Name *"
                size="small"
                error={Boolean(errors.lastName)}
                helperText={errors.lastName?.message ?? " "}
              />
            )}
          />
          <Controller
            name="accountType"
            control={control}
            render={({ field }) => (
              <TextField {...field} select label="Account Type *" size="small">
                {ACCOUNT_TYPES.map((type) => (
                  <MenuItem key={type} value={type}>
                    {type}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
          <Controller
            name="company"
            control={control}
            render={({ field }) => <TextField {...field} label="Company" size="small" />}
          />
          <Controller
            name="accountStatus"
            control={control}
            render={({ field }) => (
              <TextField {...field} select label="Account Status" size="small">
                {STATUSES.map((status) => (
                  <MenuItem key={status} value={status}>
                    {status}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
          <Controller
            name="emailNotificationEnabled"
            control={control}
            render={({ field }) => (
              <TextField {...field} select label="Email Notification" size="small">
                <MenuItem value="true">Enabled</MenuItem>
                <MenuItem value="false">Disabled</MenuItem>
              </TextField>
            )}
          />
          {!user && (
            <>
              <Controller
                name="password"
                control={control}
                rules={{
                  required: "Password is required.",
                  pattern: {
                    value: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/,
                    message: "Min 8 chars with upper, lower, digit and special character.",
                  },
                }}
                render={({ field }) => (
                  <TextField
                    {...field}
                    type="password"
                    label="Password *"
                    size="small"
                    error={Boolean(errors.password)}
                    helperText={errors.password?.message ?? " "}
                  />
                )}
              />
              <Controller
                name="confirmPassword"
                control={control}
                rules={{
                  required: "Confirm password is required.",
                  validate: (value) => value === getValues("password") || "Passwords do not match.",
                }}
                render={({ field }) => (
                  <TextField
                    {...field}
                    type="password"
                    label="Confirm Password *"
                    size="small"
                    error={Boolean(errors.confirmPassword)}
                    helperText={errors.confirmPassword?.message ?? " "}
                  />
                )}
              />
            </>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} color="inherit">
          Cancel
        </Button>
        <Button onClick={handleSubmit(save)} variant="contained" disabled={busy} sx={{ background: "linear-gradient(135deg,#2A276E,#3F3B99)", borderRadius: 2, px: 3, "&:hover": { background: "linear-gradient(135deg,#242162,#2A276E)" } }}>
          {busy ? <CircularProgress size={20} color="inherit" /> : "Save"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
export default function UserManagementPage() {
  const [users, setUsers] = useState<User[] | null>(cachedUsers);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [formOpen, setFormOpen] = useState(false);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [viewUser, setViewUser] = useState<User | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmKind | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [snack, setSnack] = useState<Snack>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<"pdf" | "xlsx" | null>(null);
  const [downloadMenuAnchor, setDownloadMenuAnchor] = useState<HTMLElement | null>(null);
  const load = () => {
    getUsers()
      .then(setUsers)
      .catch((err: Error) => setError(err.message));
  };
  useEffect(() => {
    let active = true;
    const doLoad = async () => {
      try {
        const data = await getUsers();
        cachedUsers = data;
        if (active) setUsers(data);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load users.");
      }
    };
    void doLoad();
    return () => {
      active = false;
    };
  }, []);
  const emails = useMemo(() => (users ?? []).map((user) => user.email), [users]);
  const paged = useMemo(
    () => (users ?? []).slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [users, page, rowsPerPage]
  );
  const handleDownload = async (format: "pdf" | "xlsx") => {
    setDownloadMenuAnchor(null);
    setDownloading(format);
    setError(null);
    try {
      await downloadAdminList("/api/users/export", format, "user_management");
      void logAuditEvent({ event: "USER_LIST_DOWNLOADED", action: "Download User List", module: "User Management", description: `Downloaded user list as ${format === "pdf" ? "PDF" : "Excel"}.`, metadata: { format, recordCount: users?.length ?? 0 } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download users.");
    } finally { setDownloading(null); }
  };
  const handleSendVerification = async (user: User) => {
    if (sending === user.id) return;
    setSending(user.id);
    try {
      const result = await sendVerificationEmail(user.id);
      if ("error" in result) {
        setSnack({ message: result.error, severity: "error" });
      } else {
        setSnack({
          message:
            result.status === "already_verified"
              ? `Email already verified for "${user.username}".`
              : `Verification email sent to "${user.email}".`,
          severity: "success",
        });
        load();
      }
    } catch (err) {
      setSnack({
        message: err instanceof Error ? err.message : "Failed to send verification email",
        severity: "error",
      });
    } finally {
      setSending(null);
    }
  };
  const runAction = async () => {
    if (!confirmAction || !confirmTarget) return;
    setBusy(true);
    try {
      if (confirmAction === "disable") await disableUser(confirmTarget.id);
      else if (confirmAction === "enable") await enableUser(confirmTarget.id);
      else if (confirmAction === "reset") await resetUserPassword(confirmTarget.id);
      else await deleteUser(confirmTarget.id);
      setSnack({
        message:
          confirmAction === "disable"
            ? `User "${confirmTarget.username}" disabled.`
            : confirmAction === "enable"
              ? `User "${confirmTarget.username}" enabled.`
              : confirmAction === "reset"
                ? `Password reset issued for "${confirmTarget.username}".`
                : `User "${confirmTarget.username}" deleted.`,
        severity: "success",
      });
      setConfirmAction(null);
      setConfirmTarget(null);
      load();
    } catch (err) {
      setSnack({ message: err instanceof Error ? err.message : "Action failed.", severity: "error" });
    } finally {
      setBusy(false);
    }
  };
  const detailRows = viewUser
    ? ([
        ["Username:", viewUser.username],
        ["Email:", viewUser.email],
        ["First Name:", viewUser.firstName || "N/A"],
        ["Last Name:", viewUser.lastName || "N/A"],
        ["Account Type:", viewUser.accountType],
        ["Account Status:", viewUser.accountStatus],
        ["Last Login:", fmtDateTime(viewUser.lastLogin)],
        ["Password Expiry:", fmtDateTime(viewUser.passwordExpiry)],
        ["Creation Date:", fmtDateTime(viewUser.createdAt)],
        ["Email Notification:", viewUser.emailNotificationEnabled ? "Enabled" : "Disabled"],
      ] as Array<[string, string]>)
    : [];
  return (
    <Box sx={{ p: { xs: 2, md: 4 }, background: "linear-gradient(180deg,#F7F8FC 0%,#EEF1FA 100%)", minHeight: "100vh" }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 3, p: 3, borderRadius: 3, bgcolor: "#fff", boxShadow: "0 10px 30px rgba(42,39,110,.08)" }}>
        <Typography variant="h4" sx={{ fontWeight: 700, color: BRAND_NAVY }}>
          User Management
        </Typography>
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button
            variant="contained"
            startIcon={<FileDownloadOutlinedIcon />}
            disabled={downloading !== null}
            onClick={(event) => setDownloadMenuAnchor(event.currentTarget)}
            sx={{ background: "linear-gradient(135deg,#2A276E,#3F3B99)", px: 3, py: 1.2, borderRadius: 2.5, boxShadow: "0 8px 24px rgba(42,39,110,.25)", transition: "all .25s ease", "&:hover": { transform: "translateY(-2px)", boxShadow: "0 12px 30px rgba(42,39,110,.35)", background: "linear-gradient(135deg,#242162,#2A276E)" } }}
          >
            {downloading ? `${downloading.toUpperCase()}...` : "Download"}
          </Button>
          <Menu anchorEl={downloadMenuAnchor} open={Boolean(downloadMenuAnchor)} onClose={() => setDownloadMenuAnchor(null)}>
            <MenuItem onClick={() => void handleDownload("pdf")}>Download PDF</MenuItem>
            <MenuItem onClick={() => void handleDownload("xlsx")}>Download Excel</MenuItem>
          </Menu>
          <Button
          variant="contained"
          startIcon={<AddOutlinedIcon />}
          onClick={() => {
            setEditUser(null);
            setFormOpen(true);
          }}
          sx={{ background: "linear-gradient(135deg,#2A276E,#3F3B99)", px: 3, py: 1.2, borderRadius: 2.5, boxShadow: "0 8px 24px rgba(42,39,110,.25)", transition: "all .25s ease", "&:hover": { transform: "translateY(-2px)", boxShadow: "0 12px 30px rgba(42,39,110,.35)", background: "linear-gradient(135deg,#242162,#2A276E)" } }}
        >
          Add User
        </Button>
        </Box>
      </Box>
      {error && (
        <Typography color="error" sx={{ mb: 2 }}>
          {error}
        </Typography>
      )}
      <TableContainer
        sx={{
          border: "1px solid rgba(42,39,110,.08)",
          borderRadius: 3,
          bgcolor: "#fff",
          overflowX: "hidden",
          overflowY: "hidden",
          boxShadow: "0 12px 35px rgba(42,39,110,.08)",
          width: "100%",
          "& .MuiTable-root": { width: "100%", minWidth: 0, tableLayout: "fixed" },
        }}
      >
        <Table size="small" sx={{ width: "100%", minWidth: 0, tableLayout: "fixed" }}>
          <colgroup>
            <col style={{ width: "10%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "8%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "14%" }} />
          </colgroup>
          <TableHead>
            <TableRow sx={{ bgcolor: "#F4F5FB" }}>
              {COLUMNS.map((header) => (
                <TableCell key={header} sx={{ fontWeight: 700, color: BRAND_NAVY, whiteSpace: "nowrap" }}>
                  {header}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {!users ? (
              <TableRow>
                <TableCell colSpan={COLUMNS.length} align="center" sx={{ py: 5 }}>
                  <CircularProgress size={28} />
                </TableCell>
              </TableRow>
            ) : paged.length === 0 ? (
              <TableRow>
                <TableCell colSpan={COLUMNS.length} align="center" sx={{ py: 5 }}>
                  <Typography color="text.secondary">No users found. Click "Add User" to create one.</Typography>
                </TableCell>
              </TableRow>
            ) : (
              paged.map((user) => (
                <TableRow key={user.id} hover sx={{ transition: "all .2s ease", "&:hover": { bgcolor: "rgba(42,39,110,.04)", transform: "scale(1.001)" } }}>
                  <TableCell sx={{ overflow: "hidden", maxWidth: 0 }}>
                    <TruncatedCell value={user.username} fontWeight={600} />
                  </TableCell>
                  <TableCell sx={{ overflow: "hidden", maxWidth: 0 }}>
                    <TruncatedCell value={user.email} />
                  </TableCell>
                  <TableCell sx={{ overflow: "hidden", maxWidth: 0 }}>
                    <TruncatedCell value={user.firstName} />
                  </TableCell>
                  <TableCell sx={{ overflow: "hidden", maxWidth: 0 }}>
                    <TruncatedCell value={user.accountType} />
                  </TableCell>
                  <TableCell sx={{ overflow: "hidden", maxWidth: 0 }}>
                    <Tooltip title={user.accountStatus || "N/A"} arrow placement="top">
                      <Box component="span" sx={{ display: "inline-flex", maxWidth: "100%" }}>
                        {statusChip(user.accountStatus)}
                      </Box>
                    </Tooltip>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap", overflow: "hidden", maxWidth: 0 }}>
                    <TruncatedCell value={fmtDateTime(user.lastLogin)} />
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap", overflow: "hidden", maxWidth: 0 }}>
                    <TruncatedCell value={fmtDate(user.createdAt)} />
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap", overflow: "hidden", maxWidth: 0 }}>
                    <Tooltip
                      title={sending === user.id ? "Sending..." : user.emailVerified ? "Verified" : "Unverified"}
                      arrow
                      placement="top"
                    >
                      <Box component="span" sx={{ display: "inline-flex", maxWidth: "100%" }}>
                        {verificationChip(user.emailVerified, sending, user.id)}
                      </Box>
                    </Tooltip>
                  </TableCell>
                  <TableCell
                    sx={{
                      width: "14%",
                      minWidth: 0,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      px: 0.5,
                    }}
                  >
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "nowrap",
                        whiteSpace: "nowrap",
                        width: "100%",
                        minWidth: 0,
                      }}
                    >
                    <Tooltip title="View" arrow>
                      <IconButton size="small" sx={{ p: 0.25 }} onClick={() => setViewUser(user)}>
                        <VisibilityOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Edit" arrow>
                      <IconButton
                        size="small"
                        sx={{ p: 0.25 }}
                        onClick={() => {
                          setEditUser(user);
                          setFormOpen(true);
                        }}
                      >
                        <EditOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Send Verification Email" arrow>
                      <IconButton
                        size="small"
                        sx={{
                          p: 0.25,
                          color: user.emailVerified ? "success.main" : "primary.main",
                          "&:hover": { bgcolor: user.emailVerified ? "transparent" : "rgba(42,39,110,.06)" },
                          "&.Mui-disabled": { color: "success.main", bgcolor: "transparent" },
                        }}
                        onClick={() => handleSendVerification(user)}
                        disabled={sending !== null || user.emailVerified}
                      >
                        {sending === user.id ? (
                          <CircularProgress size={16} sx={{ color: "primary.main" }} />
                        ) : user.emailVerified ? (
                          <DoneOutlinedIcon fontSize="small" />
                        ) : (
                          <SendOutlinedIcon fontSize="small" />
                        )}
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={user.accountStatus === "Active" ? "Disable" : "Enable"} arrow>
                      <IconButton
                        size="small"
                        sx={{ p: 0.25 }}
                        onClick={() => {
                          setConfirmAction(user.accountStatus === "Active" ? "disable" : "enable");
                          setConfirmTarget(user);
                        }}
                      >
                        {user.accountStatus === "Active" ? (
                          <BlockOutlinedIcon fontSize="small" />
                        ) : (
                          <CheckCircleOutlineOutlinedIcon fontSize="small" />
                        )}
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Reset Password" arrow>
                      <IconButton
                        size="small"
                        sx={{ p: 0.25 }}
                        onClick={() => {
                          setConfirmAction("reset");
                          setConfirmTarget(user);
                        }}
                      >
                        <LockResetOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete" arrow>
                      <IconButton
                        size="small"
                        color="error"
                        sx={{ p: 0.25 }}
                        onClick={() => {
                          setConfirmAction("delete");
                          setConfirmTarget(user);
                        }}
                      >
                        <DeleteOutlineOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    </Box>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <TablePagination
          component="div"
          count={users?.length ?? 0}
          page={page}
          onPageChange={(_, p) => setPage(p)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(event) => {
            setRowsPerPage(parseInt(event.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={[5, 10, 25]}
        />
      </TableContainer>
      <UserFormDialog
        open={formOpen}
        user={editUser}
        existingEmails={emails}
        onClose={() => setFormOpen(false)}
        onSaved={(message) => {
          setSnack({ message, severity: "success" });
          load();
        }}
      />
      <DetailDialog
        open={Boolean(viewUser)}
        title="User Profile"
        rows={detailRows}
        onClose={() => setViewUser(null)}
      />
      <ConfirmDialog
        open={Boolean(confirmAction)}
        title="Please Confirm"
        message={confirmAction && confirmTarget ? CONFIRM_TEXT[confirmAction](confirmTarget.username) : ""}
        confirmLabel={confirmAction === "delete" ? "Delete" : "Confirm"}
        confirmColor={confirmAction === "delete" ? "error" : "primary"}
        busy={busy}
        onClose={() => setConfirmAction(null)}
        onConfirm={runAction}
      />
      <SnackBar snack={snack} onClose={() => setSnack(null)} />
    </Box>
  );
}
