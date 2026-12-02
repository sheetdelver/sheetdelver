import PageHeading from '../../../components/PageHeading';
import AdminServiceAvailability from '../../../components/AdminServiceAvailability';
import CatalogModulePanel from '../../../components/CatalogModulePanel';

export default function AdminAvailableModulesPage() {
    return (
        <>
            <PageHeading title="Systems - Available" description="System integrations published by enabled public catalogs." />
            <section className="admin-panel overflow-hidden rounded-lg shadow-sm">
                <AdminServiceAvailability feature="Module discovery">
                    <CatalogModulePanel mode="available" />
                </AdminServiceAvailability>
            </section>
        </>
    );
}
