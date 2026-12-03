import PageHeading from '../../../components/PageHeading';
import AdminServiceAvailability from '../../../components/AdminServiceAvailability';
import SourceProfilePanel from '../../../components/SourceProfilePanel';

export default function AdminSourcesPage() {
    return (
        <>
            <PageHeading title="Systems - Sources" description="Public catalogs used for system discovery." />
            <section className="admin-panel overflow-hidden rounded-lg shadow-sm">
                <AdminServiceAvailability feature="Catalog source management">
                    <SourceProfilePanel />
                </AdminServiceAvailability>
            </section>
        </>
    );
}
