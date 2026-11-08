"use client";

import { PageHeader } from "@/components/page-header";
import { type Page, type Panel } from "@/lib/navigation";
import { AppButton } from "@resto/ui/components/app-button";
import { PageContainer } from "@resto/ui/components/page-container";

export function EmptyPage({
  page,
  openPanel,
}: {
  page: Page
  openPanel: (p: Panel) => void
}) {
  return (
    <PageContainer>
      <PageHeader
        icon={page.icon}
        title={page.title}
        subtitle={`${page.title} for Grove & Grain.`}
        crumbs={[page.section, page.title].filter(Boolean)}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `${page.title} options` })
          }
        >
          •••
        </button>
      </PageHeader>
      <div className="coming-soon">
        <span>{page.icon}</span>
        <h2>Coming in the next build</h2>
        <p>
          The {page.title.toLowerCase()} workspace is already part of the
          navigation and data model.
        </p>
        <AppButton
          onClick={() =>
            openPanel({ type: "new", title: `Request ${page.title}` })
          }
        >
          Request this page
        </AppButton>
      </div>
    </PageContainer>
  )
}
