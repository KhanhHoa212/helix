import { toast } from "@/shared/utils/toast";
import { i18n } from "@/shared/i18n/config";
import { isSafeInternalRoute } from "@/features/notifications/utils/notificationHelpers";
import {
  chatPreviewText,
  emitChatAlert,
  type ClassMessageRealtimePayload,
} from "./classMessageRealtime";

// Bundled resources; the shared `translate` helper does not list classQa.
const tq = (key: "realtimeReply" | "realtimeAttachment") =>
  i18n.getFixedT(null, "classQa")(key);

function previewOf(payload: ClassMessageRealtimePayload): string {
  return chatPreviewText(payload.message) ?? tq("realtimeAttachment");
}

function initialOf(name: string): string {
  return (name.trim()[0] ?? "?").toLocaleUpperCase();
}

/**
 * Messenger-style chat alert: a bubble above Phin while the tab is visible, a
 * desktop notification while it is hidden. Chat never goes to the bell.
 */
export function showClassMessageAlert(
  payload: ClassMessageRealtimePayload,
  navigate: (to: string) => void,
) {
  const { message, className, linkUrl } = payload;
  const preview = previewOf(payload);
  const canOpen = isSafeInternalRoute(linkUrl);
  const open = () => {
    if (canOpen) navigate(linkUrl);
  };

  if (
    document.visibilityState !== "visible" &&
    typeof Notification !== "undefined" &&
    Notification.permission === "granted"
  ) {
    try {
      const notification = new Notification(message.senderName, {
        body: className ? `${className}: ${preview}` : preview,
        // One notification per conversation; newer messages replace it.
        tag: `class-msg-${message.classId}-${message.studentId}`,
      });
      notification.onclick = () => {
        window.focus();
        open();
        notification.close();
      };
      return;
    } catch {
      // Some browsers only allow notifications from a service worker; fall back to the popup.
    }
  }

  // Visible tab: Phin's dock shows a bubble above the dolphin. The toast is only a
  // fallback for layouts without the dock.
  if (emitChatAlert(payload)) return;

  toast.message(message.senderName, {
    id: `class-msg-${message.classId}-${message.studentId}`,
    icon: (
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white"
      >
        {initialOf(message.senderName)}
      </span>
    ),
    description: (
      <span className="block">
        {className ? (
          <span className="block text-xs text-slate-500">{className}</span>
        ) : null}
        <span className="line-clamp-2 text-slate-700">{preview}</span>
      </span>
    ),
    action: canOpen
      ? { label: tq("realtimeReply"), onClick: open }
      : undefined,
    // Sonner's icon slot is 16px; widen it for the avatar so it does not overlap the name.
    classNames: { icon: "!mr-2 !h-8 !w-8 !shrink-0" },
    duration: 6000,
  });
}
