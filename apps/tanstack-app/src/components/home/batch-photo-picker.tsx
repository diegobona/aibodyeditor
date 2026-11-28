import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "@/hooks/use-translation";
import { bodyEditConfig } from "../../../../../config/body-editor";

type Props = {
  id?: string;
  disabled?: boolean;
  onSelect: (files: File[]) => void;
  children: (trigger: { inputId: string; openPicker: () => void }) => ReactNode;
};

export function BatchPickerLaunch({ id, disabled, onSelect, children }: Props) {
  const { t } = useTranslation();
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const picker = useRef<HTMLInputElement>(null);

  function takeSelection(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length && !input.disabled) onSelect(files);
  }

  useEffect(() => {
    // A user can finish picking files from the server-rendered label before hydration.
    if (picker.current?.files?.length) takeSelection(picker.current);
  }, []);

  return <>
    <input ref={picker} id={inputId} type="file" multiple hidden disabled={disabled}
      data-batch-pick={id !== undefined ? true : undefined} aria-label={t.home.batchEditing.choose}
      accept={bodyEditConfig.allowedMimeTypes.join(",")} onChange={event => takeSelection(event.currentTarget)} />
    {children({ inputId, openPicker: () => picker.current?.click() })}
  </>;
}

export function BatchPickerHint({ id, max }: { id: string; max: number }) {
  const { t } = useTranslation();
  const copy = t.home.batchEditing;
  const [platform, setPlatform] = useState<"ctrl" | "mac" | "mobile">();
  useEffect(() => {
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
      || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setPlatform(mobile ? "mobile" : /Mac/i.test(navigator.userAgent) ? "mac" : "ctrl");
  }, []);

  const mobileHint = copy.entryHint.replace("{max}", String(max));
  const keyboardHint = platform === "mac" ? copy.multiSelectCommand : copy.multiSelectCtrl;
  return <p id={id} className="text-sm text-muted-foreground">
    {platform ? (platform === "mobile" ? mobileHint : keyboardHint) : <>
      <span className="pointer-coarse:hidden">{keyboardHint}</span>
      <span className="hidden pointer-coarse:inline">{mobileHint}</span>
    </>}
  </p>;
}
