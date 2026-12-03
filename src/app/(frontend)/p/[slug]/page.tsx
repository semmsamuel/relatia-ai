import { StudioWorkspace } from '@/components/StudioWorkspace';

interface ProjectSlugPageProps {
  params: Promise<{ slug: string }>;
}

export default async function ProjectSlugPage({ params }: ProjectSlugPageProps) {
  const { slug } = await params;
  return <StudioWorkspace initialSlug={slug} />;
}
