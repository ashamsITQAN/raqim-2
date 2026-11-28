// What a person can take away when Raqim cannot rename the files itself: a
// script that renames them, and the table of old and new names.

export interface Rename {
  from: string;
  to: string;
}

/** A Windows command file. It never replaces a file that exists, and can be run twice. */
export function windowsScript(renames: readonly Rename[]): string {
  const quote = (name: string) => name.replace(/%/g, '%%');
  const lines = ['@echo off', 'chcp 65001 >nul', 'cd /d "%~dp0"', `echo Renaming ${renames.length} files...`];
  for (const { from, to } of renames) {
    lines.push(`if exist "${quote(from)}" if not exist "${quote(to)}" ren "${quote(from)}" "${quote(to)}"`);
  }
  lines.push('echo Done.', 'pause', '');
  return lines.join('\r\n');
}

/** The same for macOS and Linux. */
export function shellScript(renames: readonly Rename[]): string {
  const quote = (name: string) => `'${name.replace(/'/g, `'\\''`)}'`;
  const lines = ['#!/bin/sh', '# Renames the files beside this script. Run it with: sh rename.sh', 'cd "$(dirname "$0")" || exit 1'];
  for (const { from, to } of renames) {
    lines.push(`[ -e ${quote(from)} ] && [ ! -e ${quote(to)} ] && mv -- ${quote(from)} ${quote(to)}`);
  }
  lines.push(`echo "Done."`, '');
  return lines.join('\n');
}

/** A table a spreadsheet opens with Arabic intact. */
export function csv(header: readonly string[], rows: readonly (readonly string[])[]): string {
  const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
  return `﻿${[header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
