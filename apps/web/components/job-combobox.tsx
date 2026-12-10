"use client";

import { useMemo, useState } from "react";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { isJobAssignable, type Job } from "@/lib/jobs";
import { cn } from "@/lib/utils";

type JobComboboxProps = {
  jobs: Job[];
  value: string;
  disabled?: boolean;
  noneLabel: string;
  searchPlaceholder: string;
  emptyLabel: string;
  unavailableHint: string;
  "data-field"?: string;
  onChange: (jobId: string) => void;
};

/** Searchable job picker for long lists — open jobs only (plus current assignment). */
export function JobCombobox({
  jobs,
  value,
  disabled,
  noneLabel,
  searchPlaceholder,
  emptyLabel,
  unavailableHint,
  "data-field": dataField,
  onChange,
}: JobComboboxProps) {
  const [open, setOpen] = useState(false);

  const options = useMemo(() => {
    const selected = value ? jobs.find((job) => job.id === value) : undefined;
    const openJobs = jobs.filter(isJobAssignable);
    if (selected && !isJobAssignable(selected)) {
      return [selected, ...openJobs.filter((job) => job.id !== selected.id)];
    }
    return openJobs;
  }, [jobs, value]);

  const selected = jobs.find((job) => job.id === value);
  const label = selected
    ? isJobAssignable(selected)
      ? selected.title
      : `${selected.title} (${unavailableHint})`
    : noneLabel;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          data-field={dataField}
          className="h-auto min-h-9 w-full justify-between font-normal"
        >
          <span className="truncate text-left">{label}</span>
          <ChevronsUpDownIcon className="size-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[var(--radix-popover-trigger-width)] p-0"
        align="start"
        side="top"
        collisionPadding={24}
      >
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList className="max-h-56">
            <CommandEmpty>{emptyLabel}</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="__none__"
                onSelect={() => {
                  onChange("");
                  setOpen(false);
                }}
              >
                <CheckIcon
                  className={cn("size-4", value ? "opacity-0" : "opacity-100")}
                  aria-hidden="true"
                />
                {noneLabel}
              </CommandItem>
              {options.map((job) => {
                const assignable = isJobAssignable(job);
                return (
                  <CommandItem
                    key={job.id}
                    value={`${job.title} ${job.location} ${job.id}`}
                    disabled={!assignable && job.id !== value}
                    onSelect={() => {
                      if (!assignable && job.id !== value) return;
                      onChange(job.id === value ? "" : job.id);
                      setOpen(false);
                    }}
                  >
                    <CheckIcon
                      className={cn(
                        "size-4",
                        value === job.id ? "opacity-100" : "opacity-0",
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {job.title}
                      {!assignable ? ` (${unavailableHint})` : null}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
