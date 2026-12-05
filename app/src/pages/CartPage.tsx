import { useNavigate } from 'react-router-dom';
import { Store } from '../utils/Store';
import { useContext } from 'react';
import { CartItem } from '../typings/Cart';
import Layout from '../layouts/Header';
import DeleteIcon from '@mui/icons-material/Delete';
import RemoveCircleOutlineIcon from '@mui/icons-material/RemoveCircleOutline';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import {
  Box,
  Button,
  Card,
  CardMedia,
  Grid,
  IconButton,
  Link,
  List,
  ListItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { urlForCart } from '../utils/image';
import useTitle from '../hooks/useTitle';
import { useTranslation } from 'react-i18next';
import EmptyState from '../utils/EmptyState';

export default function CartPage({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  useTitle(title + subtitle);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const theme = useTheme();
  // Menos de 600px: móvil. Se muestra una lista de cards en lugar de la tabla.
  // noSsr evita que al cargar se vea un instante la tabla en móvil.
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true });
  const {
    state: {
      cart: { cartItems },
    },
    dispatch,
  } = useContext(Store);

  const updateCartItemsHandler = (item: CartItem, quantity: number) => {
    if (item.countInStock < quantity) {
      alert('Lo sentimos. No contamos con stock de ese producto.');
      return;
    } else {
      dispatch({
        type: 'CART_ADD_ITEM',
        //Mantenemos el item y modificamos sólo la cantidad.
        payload: { ...item, quantity },
      });
    }
  };
  const checkOutHandler = () => {
    navigate('/orderDetails');
  };

  const removeItemHandler = (item: CartItem) => {
    dispatch({ type: 'CART_REMOVE_ITEM', payload: item });
  };

  // Props comunes de los enlaces al detalle del producto (tabla y cards)
  const productLinkProps = (item: CartItem) => ({
    href: `/products/${item.slug}`,
    onClick: () => {
      localStorage.setItem('product-slug', item.slug);
    },
    onAuxClick: () => {
      localStorage.setItem('product-slug', item.slug);
    },
  });

  // Controles de cantidad (se reutilizan en tabla y cards)
  const renderQuantityControls = (item: CartItem) => (
    <Box sx={{ display: 'flex', alignItems: 'center' }}>
      <IconButton
        onClick={() => updateCartItemsHandler(item, item.quantity - 1)}
        disabled={item.quantity === 1}
      >
        <RemoveCircleOutlineIcon />
      </IconButton>
      <span>{item.quantity}</span>
      <IconButton
        onClick={() => updateCartItemsHandler(item, item.quantity + 1)}
        disabled={item.quantity === item.countInStock}
      >
        <AddCircleOutlineIcon />
      </IconButton>
    </Box>
  );

  return (
    <div>
      <Layout title="carrito" description="a">
        <Typography component="h1" variant="h1">
          {' '}
          {t('cart.cart')}
        </Typography>
        {cartItems.length === 0 ? (
          <Box
            display={'flex'}
            justifyContent={'center'}
            alignItems={'center'}
            flex={1}
          >
            <EmptyState
              title={t('cart.emptyCart')}
              subtitle={t('cart.productLink')}
              hasSubtitleLink
              hrefSubtitle="/products"
            />
          </Box>
        ) : (
          <Grid container spacing={2}>
            <Grid item md={9} xs={12}>
              {isMobile ? (
                // MÓVIL: una card por producto
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  {cartItems.map((item) => (
                    <Card key={item._id} sx={{ p: 1.5 }}>
                      <Box sx={{ display: 'flex', gap: 1.5 }}>
                        <Link {...productLinkProps(item)} sx={{ flexShrink: 0 }}>
                          <CardMedia
                            component="img"
                            image={urlForCart(item.image)}
                            alt={item.name}
                            sx={{
                              width: 80,
                              height: 80,
                              objectFit: 'contain',
                              borderRadius: 1,
                            }}
                          />
                        </Link>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Box
                            sx={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'flex-start',
                              gap: 1,
                            }}
                          >
                            <Link {...productLinkProps(item)}>
                              <Typography>{item.name}</Typography>
                            </Link>
                            <IconButton
                              size="small"
                              color="secondary"
                              aria-label={t('cart.delete')}
                              onClick={() => removeItemHandler(item)}
                              sx={{ mt: -0.5, mr: -0.5 }}
                            >
                              <DeleteIcon color="primary" fontSize="small" />
                            </IconButton>
                          </Box>
                          <Typography sx={{ fontWeight: 'bold', mt: 0.5 }}>
                            {item.price}€
                          </Typography>
                          <Box sx={{ ml: -1, mt: 0.5 }}>
                            {renderQuantityControls(item)}
                          </Box>
                        </Box>
                      </Box>
                    </Card>
                  ))}
                </Box>
              ) : (
                // TABLET Y ESCRITORIO: tabla (más compacta en tablet)
                <TableContainer>
                  <Table
                    sx={{
                      '& .MuiTableCell-root': { px: { sm: 1, md: 2 } },
                    }}
                  >
                    <TableHead>
                      <TableRow>
                        <TableCell>
                          <Typography sx={{ fontWeight: 'bold' }}>
                            {t('cart.image')}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography
                            sx={{ fontWeight: 'bold', pl: { md: '15px' } }}
                          >
                            {t('cart.name')}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography
                            sx={{ fontWeight: 'bold', pl: { md: '35px' } }}
                          >
                            {t('cart.quantity')}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography sx={{ fontWeight: 'bold' }}>
                            {t('cart.price')}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography sx={{ fontWeight: 'bold' }}>
                            {t('cart.delete')}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {cartItems.map((item) => (
                        <TableRow key={item._id} className="align-items-center">
                          <TableCell>
                            <Link {...productLinkProps(item)}>
                              <CardMedia
                                component="img"
                                image={urlForCart(item.image)}
                                alt={item.name}
                                sx={{
                                  width: 80,
                                  height: 80,
                                  objectFit: 'contain',
                                }}
                              />
                            </Link>
                          </TableCell>
                          <TableCell>
                            <Link {...productLinkProps(item)}>
                              <Typography>{item.name}</Typography>
                            </Link>
                          </TableCell>
                          <TableCell>{renderQuantityControls(item)}</TableCell>
                          <TableCell>
                            <Typography>{item.price}€</Typography>
                          </TableCell>
                          <TableCell>
                            <IconButton
                              color="secondary"
                              onClick={() => removeItemHandler(item)}
                            >
                              <DeleteIcon color="primary"></DeleteIcon>
                            </IconButton>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Grid>
            <Grid item md={3} xs={12}>
              <Card>
                <List>
                  <ListItem>
                    <Typography variant="h2" align="center" sx={{ width: '100%' }}>
                      {t('cart.subtotal')} (
                      {cartItems.reduce((a, c) => a + c.quantity, 0)}{' '}
                      {t('cart.items')}):{' '}
                      {cartItems.reduce((a, c) => a + c.quantity * c.price, 0)}
                      {t('currency')}{' '}
                    </Typography>
                  </ListItem>
                  <ListItem>
                    <Button
                      fullWidth
                      color="primary"
                      variant="contained"
                      onClick={checkOutHandler}
                    >
                      {t('cart.checkout')}
                    </Button>
                  </ListItem>
                </List>
              </Card>
            </Grid>
          </Grid>
        )}
      </Layout>
    </div>
  );
}