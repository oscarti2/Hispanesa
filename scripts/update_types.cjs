const fs = require('fs');
let code = fs.readFileSync('src/types.ts', 'utf-8');

code = code.replace(
  "export interface ReportPreset {",
  `export interface ReportIndicator {
  id: string;
  label: string;
  field: string;
  aggregation: 'sum' | 'avg' | 'min' | 'max' | 'count';
  color?: string; // e.g. 'blue', 'green', 'indigo', etc.
}

export interface ReportPreset {`
);

code = code.replace(
  "  isPublic?: boolean;",
  "  isPublic?: boolean;\n  indicators?: ReportIndicator[];"
);

fs.writeFileSync('src/types.ts', code);
console.log('Done');
