type Statement = { text: string; values: unknown[] }
type Queryable = { query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }> }

/**
 * Gộp nhiều câu SELECT không phụ thuộc nhau vào một lượt đi về database. Từng câu giữ nguyên, chỉ được đánh số
 * lại tham số và bọc thành một cột JSON. Vì đi qua JSON nên cột thời gian trả về chuỗi ISO, không phải Date.
 */
export class QueryBundle {
  private readonly waiting: { statement: Statement; resolve: (result: { rows: never[] }) => void; reject: (error: unknown) => void }[] = []

  query<T>(text: string, values: unknown[] = []): Promise<{ rows: T[] }> {
    return new Promise((resolve, reject) => {
      this.waiting.push({ statement: { text, values }, resolve: resolve as (result: { rows: never[] }) => void, reject })
    })
  }

  async send(db: Queryable): Promise<void> {
    const batch = this.waiting.splice(0)
    if (!batch.length) return
    try {
      const { text, values } = combine(batch.map(item => item.statement))
      const [row] = (await db.query(text, values)).rows as Record<string, never[]>[]
      batch.forEach((item, index) => item.resolve({ rows: row![`r${index}`]! }))
    } catch (error) {
      for (const item of batch) item.reject(error)
    }
  }
}

const combine = (statements: Statement[]): Statement => {
  const values: unknown[] = []
  const columns = statements.map((statement, index) => {
    const offset = values.length
    values.push(...statement.values)
    const text = statement.text.replace(/\$(\d+)/g, (_, position: string) => `$${offset + Number(position)}`)
    return `(SELECT coalesce(json_agg(q), '[]'::json) FROM (\n${text}\n) q) AS r${index}`
  })
  return { text: `SELECT ${columns.join(',\n')}`, values }
}
