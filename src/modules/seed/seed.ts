import * as bcrypt from 'bcrypt';
import { connect, disconnect, model } from 'mongoose';
import { USER_ROLE, USER_STATUS } from '../../common/constants/users.constant';
import { User, UserSchema } from '../../modules/users/schemas/users.schema';

function fail(message: string): never {
  console.error(`seed: ${message}`);
  process.exit(1);
}

async function main() {
  const uri = process.env.MONGODB_URI;
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!uri) fail('MONGODB_URI is required');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    fail('SEED_ADMIN_EMAIL is missing or invalid');
  if (
    !password ||
    password.length < 12 ||
    password.length > 72 ||
    !/[A-Za-z]/.test(password) ||
    !/\d/.test(password)
  ) {
    fail(
      'SEED_ADMIN_PASSWORD must be 12-72 characters with a letter and a number',
    );
  }

  await connect(uri);

  const UserModel = model<User>(User.name, UserSchema);
  const existing = await UserModel.findOne({ email })
    .select('role')
    .lean<{ _id: string; role: string }>();

  if (existing) {
    if (existing.role === USER_ROLE.ADMIN) {
      console.log('seed: admin already exists, nothing to do');
    } else if (process.env.SEED_PROMOTE_EXISTING === 'true') {
      await UserModel.updateOne(
        { _id: existing._id },
        { $set: { role: USER_ROLE.ADMIN } },
      );
      console.log('seed: existing user promoted to admin');
    } else {
      fail(
        'a non-admin user with this email exists. Set SEED_PROMOTE_EXISTING=true to promote it',
      );
    }
  } else {
    await UserModel.create({
      firstName: process.env.SEED_ADMIN_FIRST_NAME || 'Admin',
      lastName: process.env.SEED_ADMIN_LAST_NAME || 'User',
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: USER_ROLE.ADMIN,
      status: USER_STATUS.ACTIVE,
      emailVerifiedAt: new Date(),
    });
    console.log(`seed: admin created (${email})`);
  }

  await disconnect();
}

main().catch((error) => {
  console.error('seed: failed', error instanceof Error ? error.message : error);
  process.exit(1);
});
