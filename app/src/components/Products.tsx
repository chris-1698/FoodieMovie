// React resources
import { useEffect, useState } from 'react';
// Sanity client
import client from '../utils/client';
// MUI resources
import { Alert, Box, Skeleton } from '@mui/material';
// Project resources
import DashboardProduct from './DashboardProduct';
import { getError } from '../utils/utils';
import { ApiError } from '../typings/ApiError';
import ProductFilters from '../fragments/eCommerce/ProductFilters';
import i18n from '../../i18n';

// Cuadrícula de columnas fijas por breakpoint:
// móvil 2 columnas, tablet 3, escritorio 4. Los huecos de la última fila
// quedan vacíos a la derecha, así que las cards siempre encajan en las mismas columnas.
const productsGridSx = {
	display: 'grid',
	width: '100%',
	gap: { xs: 1.5, sm: 3 },
	gridTemplateColumns: {
		xs: 'repeat(2, minmax(0, 1fr))',
		sm: 'repeat(3, minmax(0, 1fr))',
		lg: 'repeat(4, minmax(0, 1fr))',
	},
};

function ProductSkeleton() {
	return (
		<Box
			sx={{
				border: '1px solid',
				borderColor: 'grey.800',
				borderRadius: 2,
				p: { xs: 1, sm: 2 },
				bgcolor: 'grey.900',
			}}
		>
			<Skeleton
				variant="rectangular"
				sx={{ height: { xs: 140, sm: 220 }, borderRadius: 1 }}
			/>
			<Skeleton variant="text" width="50%" sx={{ fontSize: '1rem', mt: 1.5 }} />
			<Box display="flex" alignItems="center" mt={1}>
				<Skeleton variant="text" width={80} sx={{ fontSize: '0.875rem', ml: 0.5 }} />
			</Box>
			<Box display="flex" justifyContent="space-between" alignItems="center" mt={1.5}>
				<Skeleton variant="text" width={60} sx={{ fontSize: '1.25rem' }} />
				<Skeleton variant="rounded" width={90} height={36} />
			</Box>
		</Box>
	);
}

export default function Products() {
	const [productState, setProductState] = useState<any>({
		products: [],
		error: '',
		loading: true,
	});
	const [selectedCategory, setSelectedCategory] = useState<string>('all');

	const { products, error, loading } = productState;

	useEffect(() => {
		const fetchData = async () => {
			setProductState((prev: any) => ({ ...prev, loading: true }));
			try {
				const lang = i18n.language === 'en-EN' ? 'en' : 'es';

				// Mantiene todos los campos del producto y rellena countInStock
				// desde el documento de stock compartido entre idiomas
				const projection = `{ ..., "countInStock": stock->countInStock }`;

				const query =
					selectedCategory === 'all'
						? `*[_type == "product" && language == $lang]${projection}`
						: `*[_type == "product" && language == $lang && category == $category]${projection}`;

				const params =
					selectedCategory === 'all'
						? { lang }
						: { lang, category: selectedCategory };

				const products = await client.fetch(query, params);
				setProductState({ products, loading: false, error: '' });
			} catch (err) {
				setProductState({ products: [], loading: false, error: getError(err as ApiError) });
			}
		};
		fetchData();
	}, [i18n.language, selectedCategory]);

	return (
		<Box display="flex" flexDirection="column" flex={1} alignItems="center" justifyContent="center">
			<ProductFilters
				selectedCategory={selectedCategory}
				onCategoryChange={setSelectedCategory}
			/>

			{loading ? (
				<Box sx={productsGridSx}>
					{[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
						<ProductSkeleton key={i} />
					))}
				</Box>
			) : error ? (
				<Alert severity="error">{error}</Alert>
			) : (
				<Box sx={productsGridSx}>
					{products.map((product: any) => (
						<DashboardProduct key={product.slug.current} product={product} />
					))}
				</Box>
			)}
		</Box>
	);
}