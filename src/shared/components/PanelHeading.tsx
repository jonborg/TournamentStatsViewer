export function PanelHeading({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="panel-heading">
      <div><h2>{title}</h2><p>{detail}</p></div>
    </div>
  )
}
