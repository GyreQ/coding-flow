import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { dataRoot } from './db'

export function docsRoot(): string {
  return join(dataRoot(), 'docs')
}

export function reqDocDir(reqId: string): string {
  const dir = join(docsRoot(), reqId)
  mkdirSync(dir, { recursive: true })
  return dir
}

export function saveDocFile(reqId: string, fileName: string, content: string): string {
  const dir = reqDocDir(reqId)
  const abs = join(dir, fileName)
  writeFileSync(abs, content, 'utf-8')
  return join(reqId, fileName) // 相对 docsRoot，保证数据目录可整体迁移
}

export function readDocFile(relPath: string): string {
  return readFileSync(join(docsRoot(), relPath), 'utf-8')
}
