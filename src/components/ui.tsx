import * as S from "@radix-ui/react-select";
import * as D from "@radix-ui/react-dialog";
import { userMessage } from "@/shared/user-error";
import * as M from "@radix-ui/react-dropdown-menu";
import { cva } from "class-variance-authority";
import { type ComponentProps, type ReactNode, useRef, useState } from "react";
import { Check, ChevronDown, X, Trash2, BriefcaseBusiness } from "lucide-react";
import { type Person, type Trip } from "@/shared/model";
const variants = cva("btn inline-flex items-center justify-center gap-2", {
  variants: {
    variant: {
      primary: "primary",
      light: "light",
      ghost: "ghost",
      danger: "danger",
      icon: "icon",
    },
  },
  defaultVariants: { variant: "primary" },
});
export function Button({
  variant,
  className,
  ...props
}: ComponentProps<"button"> & {
  variant?: "primary" | "light" | "ghost" | "danger" | "icon";
}) {
  return (
    <button
      type="button"
      className={variants({ variant, className })}
      {...props}
    />
  );
}
export function Menu({
  label,
  children,
  trigger,
}: {
  label: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  return (
    <M.Root>
      <M.Trigger aria-label={label} className="trigger">
        {trigger}
      </M.Trigger>
      <M.Portal>
        <M.Content align="end" sideOffset={8} className="menu">
          {children}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}
export function Option({
  children,
  choose,
}: {
  children: ReactNode;
  choose: () => void;
}) {
  return (
    <M.Item className="option" onSelect={choose}>
      {children}
    </M.Item>
  );
}
type Fields = Record<string, string>;
export function Dialog({
  title,
  children,
  close,
  submit,
  label = "Save changes",
  busyLabel = "Saving…",
  submitDisabled = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  submit?: (d: Fields, form: HTMLFormElement) => void | Promise<void>;
  label?: string;
  busyLabel?: string;
  submitDisabled?: boolean;
}) {
  const [err, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <D.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <D.Portal>
        <D.Overlay className="overlay" />
        <D.Content className="dialog" aria-describedby={undefined}>
          <div className="between">
            <D.Title>{title}</D.Title>
            <D.Close aria-label="Close" disabled={busy}>
              <X />
            </D.Close>
          </div>
          <form
            onPasteCapture={(event) => {
              const input = event.target;
              if (input instanceof HTMLInputElement && input.inputMode === "decimal" &&
                  /[^0-9.]/.test(event.clipboardData.getData("text"))) {
                event.preventDefault();
              }
            }}
            onInputCapture={({ target }) => {
              if (!(target instanceof HTMLInputElement) || target.inputMode !== "decimal") return;
              const value = target.value;
              const clean = value.replace(/[^0-9.]/g, "");
              if (clean === value) return;
              const cursor = value.slice(0, target.selectionStart ?? value.length).replace(/[^0-9.]/g, "").length;
              target.value = clean;
              target.setSelectionRange(cursor, cursor);
            }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || submitDisabled || !submit) return;
              wait(true);
              try {
                const f = e.currentTarget;
                await submit(Object.fromEntries(new FormData(f)) as Fields, f);
                close();
              } catch (error) {
                set(userMessage(error));
              } finally {
                wait(false);
              }
            }}
          >
            {children}
            {err && <p role="alert">{err}</p>}
            {submit && (
              <footer>
                <Button disabled={busy} variant="ghost" onClick={close}>
                  Cancel
                </Button>
                <Button
                  disabled={busy || submitDisabled}
                  type="submit"
                  variant={
                    [
                      "Delete",
                      "Archive trip",
                      "Delete trip",
                      "Delete expense",
                    ].includes(label)
                      ? "danger"
                      : "primary"
                  }
                >
                  {busy ? busyLabel : label}
                </Button>
              </footer>
            )}
          </form>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
export function Field({
  label,
  ...props
}: ComponentProps<"input"> & { label: string }) {
  return (
    <label>
      {label}
      <input required maxLength={100} {...props} />
    </label>
  );
}

type Choices = (string | string[])[];
type DropdownProps = {
  label: string;
  options: Choices;
  value: string;
  onPick: (value: string) => void;
};
const emptyChoice = "__tripz_empty__";
export function Dropdown({ label, options, value, onPick }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);
  return (
    <S.Root
      open={open}
      onOpenChange={setOpen}
      value={value || emptyChoice}
      onValueChange={(v) => onPick(v === emptyChoice ? "" : v)}
    >
      <S.Trigger
        className="choiceTrigger"
        aria-label={label}
        style={open ? { pointerEvents: "auto" } : undefined}
        onPointerDown={() => {
          // Radix opens on mouse down but waits for click on touch.
          wasOpen.current = open;
        }}
        onClick={(event) => {
          if (wasOpen.current && event.detail > 0) {
            event.preventDefault();
            setOpen(false);
          }
        }}
      >
        <S.Value />
        <S.Icon asChild>
          <ChevronDown size={16} />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content
          className="choiceMenu"
          position="popper"
          sideOffset={5}
          collisionPadding={10}
          align="start"
        >
          <S.Viewport>
            {options.map((item) => {
              const [key, text] =
                typeof item === "string" ? [item, item] : item;
              return (
                <S.Item
                  className="choiceItem"
                  key={key}
                  value={key || emptyChoice}
                >
                  <S.ItemText>{text}</S.ItemText>
                  <S.ItemIndicator>
                    <Check size={16} />
                  </S.ItemIndicator>
                </S.Item>
              );
            })}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
export function Select({
  label,
  options,
  name,
  defaultValue,
}: Pick<DropdownProps, "label" | "options"> & {
  name: string;
  defaultValue?: string;
}) {
  const first = options[0];
  const [value, setValue] = useState(
    defaultValue ?? (typeof first === "string" ? first : (first?.[0] ?? "")),
  );
  return (
    <label>
      {label}
      <Dropdown
        label={label}
        options={options}
        value={value}
        onPick={setValue}
      />
      <input type="hidden" name={name} value={value} />
    </label>
  );
}
export function Avatar({ p }: { p: Person }) {
  return (
    <span className="avatar" title={p.name}>
      {p.pic ? (
        <img src={"/" + p.pic + ".jpg"} alt={p.name} />
      ) : (
        p.name[0].toUpperCase()
      )}
    </span>
  );
}
export function Group({ t }: { t: Trip }) {
  const visible = t.members.slice(0, 3);
  const remaining = t.members.length - visible.length;
  return (
    <div className="avatars">
      {visible.map((m) => (
        <Avatar p={m} key={m.id} />
      ))}
      {remaining > 0 && (
        <span className="avatar" style={{ minWidth: "fit-content", paddingInline: 4 }}>
          +{remaining}
        </span>
      )}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <BriefcaseBusiness size={30} />
      {children}
    </div>
  );
}
export function Heading({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="between heading">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
export function Tabs({
  items,
  value,
  onPick,
}: {
  items: string[];
  value: string;
  onPick: (s: string) => void;
}) {
  return (
    <div className="tabs">
      {items.map((i) => (
        <button
          type="button"
          key={i}
          aria-pressed={value === i}
          onClick={() => onPick(i)}
        >
          {i}
        </button>
      ))}
    </div>
  );
}

export function DeleteIcon({
  item,
  onDelete,
}: {
  item: string;
  onDelete: () => void;
}) {
  return (
    <Button
      variant="icon"
      className="deleteIcon"
      aria-label={`Delete ${item}`}
      title={`Delete ${item}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDelete();
      }}
    >
      <Trash2 />
    </Button>
  );
}
