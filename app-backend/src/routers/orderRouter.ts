//Express resources
import express, { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';

//Project resources
import { OrderModel } from '../models/orderModel';
import { CartItem } from '../types/CartItem';
import { isAuth, isAuthAsEmployee } from '../utils/utils';
import {
  reserveStock,
  releaseStock,
  StockError,
  InvalidOrderItemsError,
} from '../utils/stock';
export const orderRouter = express.Router();

//Pick up code generator
import generator from 'generate-password-ts';

orderRouter.get(
  // /api/orders/:id
  '/:id',
  isAuth,
  asyncHandler(async (req, res) => {
    const order = await OrderModel.findById(req.params.id);
    if (order) {
      res.json(order);
    } else {
      res.status(404).json({ message: 'Order not found' });
    }
  }),
);

//Para limpiar la BBDD
orderRouter.delete(
  '/deleteAll',
  isAuthAsEmployee,
  asyncHandler(async (req: Request, res: Response) => {
    OrderModel.deleteMany({});
  }),
);

orderRouter.post(
  '/',
  isAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const orderItems: CartItem[] = req.body.orderItems;
    if (!Array.isArray(orderItems) || orderItems.length === 0) {
      res.status(400).json({ message: 'Cart is empty' });
      return;
    }

    // 1. Reservar stock en Sanity (transaccional: o se descuenta todo o nada)
    try {
      await reserveStock(orderItems);
    } catch (err) {
      if (err instanceof StockError) {
        res
          .status(409)
          .json({ message: 'Insufficient stock', items: err.details });
        return;
      }
      if (err instanceof InvalidOrderItemsError) {
        res.status(400).json({ message: err.message });
        return;
      }
      throw err;
    }

    // 2. Crear el pedido. Si falla, devolver el stock que acabamos de reservar.
    try {
      const createdOrder = await OrderModel.create({
        orderItems: orderItems.map((x: CartItem) => ({
          ...x,
          product: x._id,
        })),
        orderDetails: req.body.orderDetails,
        paymentMethod: req.body.paymentMethod,
        itemsPrice: req.body.itemsPrice,
        taxPrice: req.body.taxPrice,
        totalPrice: req.body.totalPrice,
        createdAt: Date.now(),
        isPaid: false,
        paidAt: '',
        isCancelled: false,
        isDelivered: false,
        pickUpCode: generator.generate({
          length: 12,
          numbers: true,
        }),
        user: req.user._id,
      });
      res.status(201).json({ message: 'Order created', order: createdOrder });
    } catch (err) {
      await releaseStock(orderItems).catch((rollbackErr) =>
        console.error('Stock rollback failed:', rollbackErr),
      );
      throw err;
    }
  }),
);

orderRouter.put(
  '/:id/pay',
  isAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const order = await OrderModel.findById(req.params.id).populate('user');
    if (order?.isCancelled === false) {
      if (order) {
        order.isPaid = true;
        order.paidAt = new Date(Date.now());
        order.paymentResult = {
          paymentId: req.body.id,
          status: req.body.status,
          updateTime: req.body.update_time,
          emailAddress: req.body.email_address,
        };
        const updatedOrder = await order.save();
        res.send({ order: updatedOrder, message: 'Order paid succesfully!' });
      } else {
        res.status(404).send({ message: 'Order not found' });
      }
    } else {
      res.status(412).send({ message: 'Order is cancelled!' });
    }
  }),
);
// Anterior endpoint
// orderRouter.get(
//   // 27/09/2023
//   // Fallaba porque estaba siguiendo el formato de
//   // api/orders/:id, por lo que estaba tomando "mine" como id y fallaba al hacer
//   // el casteo a Order, porque mine no es un ObjectId válido.
//   // Respuesta de 43 likes https://stackoverflow.com/questions/14940660/whats-mongoose-error-cast-to-objectid-failed-for-value-xxx-at-path-id
//   '/mine/orderHistory',
//   isAuth,
//   asyncHandler(async (req: Request, res: Response) => {
//     // console.log('The request: ', req);

//     const orders = await OrderModel.find({
//       user: req.user._id,
//     }).sort({ createdAt: -1, paidAt: -1 });
//     res.json(orders);
//   }),
// );

orderRouter.get(
  '/mine/orderHistory',
  isAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 5;

    const skip = (page - 1) * limit;

    const totalOrders = await OrderModel.countDocuments({
      user: req.user._id,
    });

    const orders = await OrderModel.find({
      user: req.user._id,
    })
      .sort({ createdAt: -1, paidAt: -1 })
      .skip(skip)
      .limit(limit);

    res.json({
      orders,
      totalOrders,
      page,
      totalPages: Math.ceil(totalOrders / limit),
    });
  }),
);

orderRouter.get(
  `/order/getPendingOrders`,
  isAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const orders = await OrderModel.count({
      isCancelled: false,
      isPaid: false,
      user: req.user._id,
    });
    if (orders === 0) {
      res.status(200).send({ message: 'Deletion correct!', orders });
    } else {
      res.status(200).send({ message: 'You have pending orders', orders });
    }
  }),
);

orderRouter.get(
  '/all/allOrders',
  isAuthAsEmployee,
  asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(1, Number(req.query.limit) || 5);
    const skip = (page - 1) * limit;

    const [orders, totalCount] = await Promise.all([
      OrderModel.find({})
        .sort({ createdAt: -1, paidAt: -1 })
        .skip(skip)
        .limit(limit),
      OrderModel.countDocuments({}),
    ]);

    res.json({ orders, totalCount });
  }),
);

orderRouter.get(
  '/orders/searchOrder/:searchTerm',
  isAuthAsEmployee,
  asyncHandler(async (req: Request, res: Response) => {
    const orders = await OrderModel.find({
      pickUpCode: { $regex: req.params.searchTerm || '' },
    });
    if (orders) {
      res.json(orders);
    } else {
      res.status(404).send({ message: 'No orders found' });
    }
  }),
);

orderRouter.put(
  '/order/deliverOrder',
  isAuthAsEmployee,
  asyncHandler(async (req: Request, res: Response) => {
    const order = await OrderModel.findById(req.body.id);
    if (order?.isCancelled === false) {
      if (
        order &&
        order.isDelivered === false &&
        order.paymentMethod === 'PayPal'
      ) {
        order.isDelivered = true;
        const updatedOrder = await order.save();
        res.send({ order: updatedOrder, message: 'Order delivered!' });
      } else if (order && order?.isDelivered === true) {
        res.status(412).send({ message: 'Order already delivered!' });
      } else {
        res.status(404).send({ message: 'Order not found' });
      }
    } else {
      res.status(412).send({ message: 'Order is cancelled!' });
    }
  }),
);

orderRouter.put(
  '/order/confirmOrder',
  isAuthAsEmployee,
  asyncHandler(async (req: Request, res: Response) => {
    const order = await OrderModel.findById(req.body.id);
    if (order?.isCancelled === false) {
      if (
        order &&
        order.paymentMethod === 'Cash' &&
        order.isDelivered === false &&
        order.isPaid === false
      ) {
        order.isDelivered = true;
        order.isPaid = true;
        order.paidAt = new Date();
        const updatedOrder = await order.save();
        res.send({ order: updatedOrder, message: 'Order confirmed!' });
      } else if (order && order.isDelivered === true && order.isPaid === true) {
        res.status(412).send({ message: 'Order already confirmed!' });
      } else {
        res.status(404).send({ message: 'Order not found' });
      }
    } else {
      res.status(412).send({ message: 'Order is cancelled!' });
    }
  }),
);

orderRouter.put(
  `/order/cancelOrder`,
  isAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const order = await OrderModel.findById(req.body.id);
    if (!order) {
      res.status(404).send({ message: 'Order not found' });
      return;
    }
    if (order.isCancelled) {
      res.status(412).send({ message: 'Order already cancelled!' });
      return;
    }
    if (order.isDelivered) {
      // Un pedido entregado ya salió del local: no se cancela ni se repone stock
      res.status(412).send({ message: 'Order already delivered!' });
      return;
    }

    // Cancelación atómica: solo UNA petición puede pasar de "no cancelado" a
    // "cancelado". Quien gana la carrera es el único que devuelve el stock,
    // así un doble clic o un reintento nunca lo repone dos veces.
    const cancelledOrder = await OrderModel.findOneAndUpdate(
      { _id: order._id, isCancelled: { $ne: true }, isDelivered: false },
      { $set: { isCancelled: true } },
      { new: true },
    );
    if (!cancelledOrder) {
      res
        .status(412)
        .send({ message: 'Order already cancelled or delivered!' });
      return;
    }

    try {
      await releaseStock(cancelledOrder.orderItems);
    } catch (err) {
      // Si no se pudo devolver el stock, deshacer la cancelación para poder reintentar
      await OrderModel.updateOne(
        { _id: order._id },
        { $set: { isCancelled: false } },
      );
      throw err;
    }

    res.send({
      order: cancelledOrder,
      message: 'Order cancelled successfully',
    });
  }),
);
